import assert from "node:assert/strict";
import test from "node:test";

import {
  eventMatchesSelection,
  eventStagesInWindow,
  formalEventLevel,
  projectHistoryReplayAlerts,
  resolveRuntimeEvent,
  selectEventTrendDefinitions,
} from "../src/eventSelection.js";
import {
  appendChannelFrame,
  applyEventProjection,
  carryForwardMeasurements,
  channelAcceptsFrames,
  createModeChannels,
  mapWarningEvent,
  mergeRuntimeAlerts,
  filterAlertsByMonitoredWells,
} from "../src/backendRuntime.js";

function eventRecord({ id, wellId, wellName, title }) {
  return ["12:00:00", wellName, 2, title, "", "活动中", "未确认", {
    id,
    warningId: id,
    backendEventId: `${wellId}:${id}`,
    wellId,
    wellName,
  }];
}

test("a selected event keeps its own snapshot when a refresh only contains another well", () => {
  const selected = eventRecord({
    id: 19,
    wellId: "rt_moxi_019_h9",
    wellName: "磨溪019-H9",
    title: "出口流量持续偏离",
  });
  const otherWell = eventRecord({
    id: 201,
    wellId: "rt_zu_201_h6",
    wellName: "足201H6",
    title: "当前未发现需提示的参数异常",
  });

  assert.equal(resolveRuntimeEvent([otherWell], 19, selected, "rt_moxi_019_h9"), selected);
});

test("a missing selected event without a snapshot resolves to null, never the first row", () => {
  const otherWell = eventRecord({
    id: 201,
    wellId: "rt_zu_201_h6",
    wellName: "足201H6",
    title: "压力短时偏离",
  });

  assert.equal(resolveRuntimeEvent([otherWell], 19, null, "rt_moxi_019_h9"), null);
});

test("without an explicit selection, only the selected well may supply the default event", () => {
  const moxi = eventRecord({
    id: 19,
    wellId: "rt_moxi_019_h9",
    wellName: "磨溪019-H9",
    title: "出口流量持续偏离",
  });
  const otherWell = eventRecord({
    id: 201,
    wellId: "rt_zu_201_h6",
    wellName: "足201H6",
    title: "压力短时偏离",
  });

  assert.equal(resolveRuntimeEvent([otherWell, moxi], null, null, "rt_moxi_019_h9"), moxi);
  assert.equal(resolveRuntimeEvent([otherWell], null, null, "rt_moxi_019_h9"), null);
  assert.equal(eventMatchesSelection(moxi, "rt_moxi_019_h9:19"), true);
});

test("an incomplete warning refresh does not make an active L2+ event flash away", () => {
  const activeMoxiEvent = {
    backendEventId: "moxi:event-19",
    wellId: "moxi",
    backendLevel: 0,
    peakBackendLevel: 3,
    eventState: "Recovery",
  };
  const ordinaryObservation = {
    backendEventId: "moxi:observation-1",
    wellId: "moxi",
    backendLevel: 1,
    peakBackendLevel: 1,
  };

  assert.deepEqual(
    mergeRuntimeAlerts([activeMoxiEvent, ordinaryObservation], []),
    [activeMoxiEvent],
  );
});

test("a resolved database event remains a formal L2 event after its current level returns to L0", () => {
  assert.equal(formalEventLevel({
    backendLevel: 0,
    peakBackendLevel: 2,
    eventState: "Resolved",
  }), 2);
});

test("history replay frames never change the realtime cursor or window", () => {
  const channels = createModeChannels();
  appendChannelFrame(channels.realtime, { time: "2025-01-22 19:00:00", sourceRowNo: 10 });
  appendChannelFrame(channels.historyReplay, { time: "2025-01-22 18:00:00", sourceRowNo: 3 });

  assert.equal(channels.realtime.cursor.sampleTime, "2025-01-22 19:00:00");
  assert.equal(channels.realtime.rows.length, 1);
  assert.equal(channels.historyReplay.cursor.sampleTime, "2025-01-22 18:00:00");
  assert.equal(channels.historyReplay.rows.length, 1);
});

test("history event projection stays isolated from the realtime channel", () => {
  const channels = createModeChannels();
  const replaySpan = { eventId: "replay-current:candidate-1" };
  const replayNode = { eventId: replaySpan.eventId, eventName: "normal_to_open" };
  applyEventProjection(channels.historyReplay, {
    eventSpans: [replaySpan],
    lifecycleEvents: [replayNode],
  });

  assert.deepEqual(channels.historyReplay.eventSpans, [replaySpan]);
  assert.deepEqual(channels.historyReplay.lifecycleNodes, [replayNode]);
  assert.deepEqual(channels.realtime.eventSpans, []);
  assert.deepEqual(channels.realtime.lifecycleNodes, []);
});

test("database warning mapping keeps canonical event identity and well fallback", () => {
  const mapped = mapWarningEvent({
    eventId: "replay-1:candidate-3",
    warningId: 41,
    wellId: 7,
    wellName: "磨溪019-H9",
    currentLevel: 0,
    highestLevel: 2,
    startTime: "2025-01-22 18:02:16",
    incidentState: "Resolved",
    abnormalParameters: ["总池体积持续增加"],
  });

  assert.equal(mapped.id, "replay-1:candidate-3");
  assert.equal(mapped.wellId, "7");
  assert.equal(formalEventLevel(mapped), 2);
  assert.deepEqual(mapped.activeSignals, ["总池体积持续增加"]);
});

test("database ended status overrides a stale active incident state", () => {
  const mapped = mapWarningEvent({
    eventId: "stopped-session:event-1",
    wellKey: "蓬兴103",
    status: "ended",
    incidentState: "active",
    currentLevel: 3,
    highestLevel: 3,
  });
  assert.equal(mapped.lifecycleStatus, "ended");
  assert.equal(mapped.eventState, "ended");
});

test("a persisted end time closes a stale recovery warning", () => {
  const mapped = mapWarningEvent({
    eventId: "replay-session:candidate-2",
    wellKey: "磨溪019-H9",
    status: "active",
    incidentState: "recovery",
    startTime: "2025-01-22 07:55:00",
    endTime: "2025-01-22 08:01:37",
    currentLevel: 0,
    highestLevel: 3,
  });
  assert.equal(mapped.lifecycleStatus, "ended");
  assert.equal(mapped.endTime, "2025-01-22 08:01:37");
});

test("history replay rejects frames until the operator explicitly starts it", () => {
  const channel = createModeChannels().historyReplay;
  channel.status = "ready";
  assert.equal(channelAcceptsFrames(channel, "historyReplay"), false);
  channel.status = "running";
  assert.equal(channelAcceptsFrames(channel, "historyReplay"), true);
});

test("a sparse frame carries the last measurement without overwriting identity fields", () => {
  const previous = {
    time: "2025-01-22 18:00:00",
    sourceRowNo: 10,
    flowIn: 32.5,
    spp: 18.2,
  };
  const next = carryForwardMeasurements(previous, {
    time: "2025-01-22 18:00:01",
    sourceRowNo: 11,
    flowIn: null,
    spp: 18.4,
  });

  assert.equal(next.flowIn, 32.5);
  assert.equal(next.spp, 18.4);
  assert.equal(next.time, "2025-01-22 18:00:01");
  assert.equal(next.sourceRowNo, 11);
});

test("events from wells not selected for monitoring are excluded from the workspace", () => {
  const alerts = [
    { id: "px-1", wellId: "蓬兴103" },
    { id: "mx-1", wellId: "磨溪019-H9" },
  ];
  assert.deepEqual(filterAlertsByMonitoredWells(alerts, ["磨溪019-H9"]), [alerts[1]]);
});

test("event detail selects only trend channels named by abnormal parameters", () => {
  const pitOnly = selectEventTrendDefinitions({
    primaryParameter: "总池体积持续增加",
    abnormalParameters: ["总池体积持续增加"],
  });
  assert.deepEqual(pitOnly.map((item) => item.key), ["pitVolume"]);

  const pressureAndOutlet = selectEventTrendDefinitions({
    abnormalParameters: ["立管压力降低", "出口流量持续升高"],
  });
  assert.deepEqual(pressureAndOutlet.map((item) => item.key), ["outletFlow", "standpipePressure"]);
});

test("swimlane excludes lifecycle nodes outside the visible time window", () => {
  const nodes = [
    { eventId: "event-1", timestamp: "2025-01-22T18:06:00+08:00" },
    { eventId: "event-1", timestamp: "2025-01-22T20:17:00+08:00" },
    { eventId: "event-2", timestamp: "2025-01-22T20:17:30+08:00" },
  ];
  assert.deepEqual(
    eventStagesInWindow(
      nodes,
      "event-1",
      "2025-01-22T20:16:00+08:00",
      "2025-01-22T20:18:00+08:00",
    ),
    [nodes[1]],
  );
});

test("history event cards contain only formal events from the current replay session", () => {
  const alerts = projectHistoryReplayAlerts({
    sessionCode: "replay-current",
    wellId: "rt_000005",
    wellName: "磨溪019-H9",
    eventSpans: [
      {
        eventId: "replay-current:candidate-1",
        eventTitle: "总池体积持续增加",
        primaryParameter: "总池体积持续增加",
        candidateId: 1,
        startTime: "2025-01-22T10:02:16+08:00",
        endTime: "2025-01-22T10:08:16+08:00",
        currentLevel: 2,
        highestLevel: 3,
        lifecycleStatus: "open",
        sampleCount: 18,
      },
      {
        eventId: "replay-previous:candidate-8",
        candidateId: 8,
        startTime: "2025-01-21T08:00:00+08:00",
        currentLevel: 4,
        highestLevel: 4,
        lifecycleStatus: "open",
      },
      {
        eventId: "replay-current:candidate-2",
        candidateId: 2,
        startTime: "2025-01-22T10:05:00+08:00",
        currentLevel: 1,
        highestLevel: 1,
        lifecycleStatus: "watch",
      },
    ],
    lifecycleNodes: [
      {
        eventId: "replay-current:candidate-1",
        timestamp: "2025-01-22T10:02:16+08:00",
        eventName: "normal_to_open",
        publicLevel: 3,
        reason: "总池体积持续增加；出口流量同步升高。",
      },
      {
        eventId: "replay-previous:candidate-8",
        timestamp: "2025-01-21T08:00:00+08:00",
        eventName: "normal_to_open",
        publicLevel: 4,
        reason: "不应展示的上一轮事件",
      },
    ],
  });

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].backendEventId, "replay-current:candidate-1");
  assert.equal(alerts[0].sessionCode, "replay-current");
  assert.equal(alerts[0].wellId, "rt_000005");
  assert.equal(alerts[0].title, "总池体积持续增加");
  assert.equal(alerts[0].peakBackendLevel, 3);
  assert.equal(alerts[0].eventState, "ended");
  assert.equal(alerts[0].lifecycleStatus, "ended");
});

test("history event cards stay empty before a replay session exists", () => {
  assert.deepEqual(projectHistoryReplayAlerts({
    sessionCode: "",
    eventSpans: [{
      eventId: "old-session:candidate-1",
      startTime: "2025-01-22T10:02:16+08:00",
      currentLevel: 3,
      highestLevel: 3,
    }],
  }), []);
});

test("event window filtering preserves the literal clock across legacy timestamp suffixes", () => {
  const stages = eventStagesInWindow([
    {eventId:'same',timestamp:'2026-10-20T17:04:16+08:00'},
    {eventId:'same',timestamp:'2026-10-20T09:04:16Z'},
  ],'same','2026-10-20T17:00:00Z','2026-10-20 17:10:00');
  assert.equal(stages.length,1);
  assert.equal(stages[0].timestamp,'2026-10-20T17:04:16+08:00');
});
