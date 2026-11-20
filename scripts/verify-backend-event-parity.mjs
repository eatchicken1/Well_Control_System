import fs from 'node:fs';
import assert from 'node:assert/strict';
import { projectEventLane, eventPresentation } from '../precision-white/prototype/src/eventWorkspace.js';
import { projectHistoryReplayAlerts } from '../precision-white/prototype/src/eventSelection.js';
import { parseSourceDateMs } from '../src/app/lib/sourceTime.ts';
import { projectWarningLevelCurve } from '../precision-white/prototype/src/eventLevelCurve.js';

const bundle = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const { frames, projection, sessionCode } = bundle;
const lanes = projectEventLane({ ...projection, lifecycleNodes: projection.lifecycleEvents,
  sessionCode, range: 180, windowEnd: frames.at(-1).sampleTime });
const mismatches = [];
const levelCurve = projectWarningLevelCurve({ rows: frames.map(frame => ({ time: frame.sampleTime, backendLevel: frame.warning.level })),
  windowEnd: frames.at(-1).sampleTime, range: 180 });
const curveSamples = new Map(levelCurve.samples.map(sample => [sample.at, sample.level]));
const curveMismatches = frames.filter(frame => curveSamples.get(parseSourceDateMs(frame.sampleTime)) !== frame.warning.level);
let checked = 0;
for (const frame of frames) {
  const at = parseSourceDateMs(frame.sampleTime);
  const id = frame.eventId;
  const lane = lanes.find(lane => lane.key === id);
  const point = 100 - (parseSourceDateMs(frames.at(-1).sampleTime) - at) / (180 * 60_000) * 100;
  const segment = lane?.segments.find(segment => point >= segment.top - 1e-8 && point < segment.bottom - 1e-8);
  const actual = segment?.level ?? 0;
  if (frame.warning.level > 0 || segment) checked++;
  if (actual !== frame.warning.level) mismatches.push({ at: frame.sampleTime, id, expected: frame.warning.level, actual });
}
// Verify the same authoritative presentation survives the replay/list adapter.
const alerts = projectHistoryReplayAlerts({ sessionCode, wellId: bundle.wellId,
  eventSpans: projection.eventSpans, lifecycleNodes: projection.lifecycleEvents,
  observedAt: frames.at(-1).sampleTime });
for (const alert of alerts) {
  const span = projection.eventSpans.find(span => span.eventId === alert.backendEventId);
  assert.equal(eventPresentation(alert).title, span.eventTitle.replace(/^L[0-4]\s*[:：]\s*/, ''));
  assert.equal(eventPresentation(alert).description, span.physicalDescription);
  assert.equal(alert.startTime, span.startTime);
  assert.equal(alert.endTime || '', span.endTime || '');
  assert.equal(alert.peakBackendLevel, span.highestLevel);
  assert.equal(alert.currentBackendLevel, span.currentLevel);
}
const result = { frames: frames.length, checked, incidents: lanes.length, timelineNodes: projection.lifecycleEvents.length,
  l3Frames: frames.filter(frame => frame.warning.level === 3).length,
  l4Frames: frames.filter(frame => frame.warning.level === 4).length,
  algorithmVersion: bundle.algorithmVersion, configurationHash: bundle.configurationHash,
  mismatches: mismatches.length, curveMismatches: curveMismatches.length, examples: mismatches.slice(0, 5), listPresentationMatches: true };
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
assert.equal(mismatches.length, 0, 'Frontend lane differs from authoritative per-frame warning levels');
assert.equal(curveMismatches.length, 0, 'Compact warning curve differs from authoritative per-frame warning levels');
