import { Activity, AlertTriangle, ArrowDown, Bell, CheckCircle2, Circle, Eye } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  filterMonitoringEvents,
  monitoringEventVisualTone,
  restoreFollowLatest,
  selectRecentMonitoringEvents,
  updateFollowLatestForScroll,
  type FollowLatestState,
  type MonitoringEventFilter,
  type MonitoringEventStreamItem,
  type MonitoringLifecycleStatus,
} from '../lib/monitoringEventStream';

const FILTERS: Array<{ value: MonitoringEventFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'alarms', label: '告警 L2+' },
  { value: 'unacknowledged', label: '未确认' },
];

// Live sessions accumulate events indefinitely; the stream viewport keeps a
// bounded newest-window so long-running monitors cannot grow the DOM without
// limit. The full history lives in 报警管理 (server-paged).
const MAX_STREAM_ITEMS = 8;

const TONE_CLASSES = {
  neutral: 'border-l-slate-300 bg-white text-slate-700 dark:border-l-slate-600 dark:bg-slate-950/30 dark:text-slate-200',
  amber: 'border-l-amber-500 bg-amber-50/55 text-slate-800 dark:border-l-amber-400 dark:bg-amber-950/15 dark:text-slate-100',
  orange: 'border-l-orange-500 bg-orange-50/60 text-slate-900 dark:border-l-orange-400 dark:bg-orange-950/15 dark:text-slate-50',
  red: 'border-l-red-600 bg-red-50/60 text-slate-950 dark:border-l-red-500 dark:bg-red-950/15 dark:text-slate-50',
} as const;

const BADGE_CLASSES = {
  neutral: 'border-slate-300 bg-transparent text-slate-600 dark:border-slate-600 dark:text-slate-300',
  amber: 'border-amber-300 bg-amber-100/60 text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200',
  orange: 'border-orange-300 bg-orange-100/60 text-orange-800 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-200',
  red: 'border-red-300 bg-red-100/60 text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200',
} as const;

function durationLabel(duration: number) {
  if (duration < 1_000) return '<1秒';
  const seconds = Math.round(duration / 1_000);
  if (seconds < 60) return `${seconds}秒`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return rest ? `${minutes}分${rest}秒` : `${minutes}分钟`;
  const hours = Math.floor(minutes / 60);
  return `${hours}小时${minutes % 60}分`;
}

function clockLabel(value: string) {
  const match = String(value || '').match(/(\d{2}:\d{2}:\d{2})/);
  return match?.[1] || value || '--:--:--';
}

function lifecycleLabel(status: MonitoringLifecycleStatus) {
  if (status === 'active') return '进行中';
  if (status === 'hold') return '保持（解释冻结）';
  if (status === 'watching') return '观察中';
  if (status === 'recovering') return '恢复中';
  if (status === 'closedUnresolved') return '已关闭·未解除';
  return '已结束';
}

function StatusIcon({ item }: { item: MonitoringEventStreamItem }) {
  if (item.kind === 'observation') return <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  // A closed-but-unresolved incident is not a success: it must not borrow the
  // green completion check. Only fully ended events do.
  if (item.lifecycleStatus === 'closedUnresolved') return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (item.lifecycleStatus === 'recovering') return <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (!item.isActive) return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (item.currentLevel >= 4) return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  return <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

// Row identity (item.id + content reference) drives reconciliation: with
// stable ids and bucketed durations an unchanged row renders exactly once.
// onOpen is deliberately excluded from the comparator — it closes over stable
// navigate/state and must not invalidate the row.
const EventRow = memo(function EventRow({ item, onOpen }: { item: MonitoringEventStreamItem; onOpen?: () => void }) {
  const tone = monitoringEventVisualTone(item);
  const primaryBadgeLevel = item.kind === 'alarm' && !item.isActive ? item.peakLevel : item.currentLevel;
  const content = (
    <>
      <div className="flex min-w-0 items-center gap-1.5 leading-4">
        <StatusIcon item={item} />
        <time className="w-[4.1rem] shrink-0 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">{clockLabel(item.startTime)}</time>
        <span className={`rounded border px-1 py-px text-[9px] font-bold leading-3 ${BADGE_CLASSES[tone]}`}>{item.kind === 'alarm' && !item.isActive ? '峰 ' : ''}L{item.kind === 'observation' ? 1 : primaryBadgeLevel}</span>
        <span className={`min-w-0 flex-1 truncate text-[11px] ${tone === 'orange' || tone === 'red' ? 'font-semibold' : 'font-medium'}`}>{item.message}</span>
        {item.kind === 'alarm' && item.isActive && item.peakLevel > item.currentLevel ? (
          <span className="shrink-0 rounded border border-slate-300 px-1 text-[9px] font-semibold text-slate-600 dark:border-slate-600 dark:text-slate-300">峰 L{item.peakLevel}</span>
        ) : null}
        {item.kind === 'alarm' && item.isActive && item.ackStatus === 'unacknowledged' ? (
          <span className="flex shrink-0 items-center gap-1 text-[9px] font-semibold text-red-700 dark:text-red-300"><Circle className="h-2 w-2 fill-current" aria-hidden="true" />未确认</span>
        ) : (
          <span className="shrink-0 text-[9px] text-slate-500 dark:text-slate-400">{item.kind === 'observation' ? '无需确认' : item.ackStatus === 'acknowledged' ? '已确认' : lifecycleLabel(item.lifecycleStatus)}</span>
        )}
      </div>
      <div className="mt-0.5 flex items-center gap-1 pl-5 text-[9px] leading-3 text-slate-500 dark:text-slate-400">
        <span>{clockLabel(item.startTime)}–{clockLabel(item.endTime)}</span>
        <span aria-hidden="true">·</span>
        <span>持续 {durationLabel(item.duration)}</span>
        {item.kind === 'alarm' ? <><span aria-hidden="true">·</span><span>{item.isActive ? `当前 L${item.currentLevel}` : `当前 L${item.currentLevel} · ${lifecycleLabel(item.lifecycleStatus)}`}</span></> : null}
      </div>
      {item.description ? <div className="mt-1 line-clamp-2 pl-5 text-[10px] leading-4 text-slate-600 dark:text-slate-300">{item.description}</div> : null}
    </>
  );

  const classes = `block w-full border-b border-b-slate-200 border-l-[3px] px-2 py-1.5 text-left dark:border-b-slate-800 ${TONE_CLASSES[tone]}`;
  return onOpen ? (
    <button type="button" className={`${classes} hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-600`} onClick={onOpen} aria-label={`查看当前 L${item.currentLevel}、峰值 L${item.peakLevel} 告警事件详情：${item.message}`}>
      {content}
    </button>
  ) : <div className={classes} aria-label={`查看事件：${item.message}`}>{content}</div>;
}, (prev, next) => prev.item === next.item);

export function MonitoringEventStream({
  items,
  wellName,
  wellKey,
}: {
  items: MonitoringEventStreamItem[];
  wellName: string;
  wellKey: string;
}) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<MonitoringEventFilter>('all');
  const viewportRef = useRef<HTMLDivElement>(null);
  const followRef = useRef<FollowLatestState>({ isFollowing: true, newEventCount: 0, itemCount: items.length });
  const [followState, setFollowState] = useState(followRef.current);
  const cappedItems = useMemo(
    () => selectRecentMonitoringEvents(items, MAX_STREAM_ITEMS),
    [items],
  );
  const overflowCount = Math.max(0, items.length - cappedItems.length);
  const visibleItems = useMemo(() => filterMonitoringEvents(cappedItems, filter), [filter, cappedItems]);
  // Fixed-scope statistics for this well+session window: "进行中/待确认/累计"
  // use the live incident state; the peak distribution is bucketed by
  // peakLevel only, so a level change during recovery never reshuffles counts.
  const alarmItems = useMemo(() => cappedItems.filter((item) => item.kind === 'alarm'), [cappedItems]);
  const stats = useMemo(() => ({
    active: alarmItems.filter((item) => item.isActive).length,
    unacknowledged: alarmItems.filter((item) => item.isActive && item.ackStatus === 'unacknowledged').length,
    total: alarmItems.length,
    peak2: alarmItems.filter((item) => item.peakLevel === 2).length,
    peak3: alarmItems.filter((item) => item.peakLevel === 3).length,
    peak4: alarmItems.filter((item) => item.peakLevel >= 4).length,
    observation: cappedItems.filter((item) => item.kind === 'observation').length,
  }), [alarmItems, cappedItems]);
  const highestActiveLevel = cappedItems.reduce((highest, item) => item.kind === 'alarm' && item.isActive ? Math.max(highest, item.currentLevel) : highest, 0);

  const scrollToLatest = (behavior: ScrollBehavior = 'smooth') => {
    const viewport = viewportRef.current;
    if (viewport) viewport.scrollTo({ top: viewport.scrollHeight, behavior });
  };

  // New-event detection by incident identity (not array length): only a new
  // ACTIVE ALARM scrolls or raises the badge — observation spans appearing or
  // sliding out of the lane window must never move the list.
  const knownAlarmIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const activeAlarmIds = new Set(
      cappedItems
        .filter((item) => item.kind === 'alarm' && item.isActive)
        .map((item) => item.backendEventId || item.id),
    );
    let added = 0;
    activeAlarmIds.forEach((id) => {
      if (!knownAlarmIdsRef.current.has(id)) added += 1;
    });
    knownAlarmIdsRef.current = activeAlarmIds;
    if (added === 0) return;
    if (followRef.current.isFollowing) {
      requestAnimationFrame(() => scrollToLatest('auto'));
      return;
    }
    const next = { ...followRef.current, newEventCount: followRef.current.newEventCount + added };
    followRef.current = next;
    setFollowState(next);
  }, [cappedItems]);

  useEffect(() => {
    if (followRef.current.isFollowing) requestAnimationFrame(() => scrollToLatest('auto'));
  }, [filter]);

  useEffect(() => {
    followRef.current = { isFollowing: true, newEventCount: 0, itemCount: cappedItems.length };
    knownAlarmIdsRef.current = new Set();
    setFollowState(followRef.current);
    requestAnimationFrame(() => scrollToLatest('auto'));
  }, [wellKey]);

  // Screen-reader announcements: only new L2+ alarms and escalations, never
  // per-frame text churn (the scroll container itself must stay silent).
  const [broadcast, setBroadcast] = useState('');
  const broadcastLevelsRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    const activeAlarms = cappedItems.filter((item) => item.kind === 'alarm' && item.isActive);
    let message = '';
    activeAlarms.forEach((item) => {
      const key = item.backendEventId || item.id;
      const previous = broadcastLevelsRef.current.get(key);
      if (previous === undefined) {
        message = message ? `${message};新告警 ${item.message},当前 L${item.currentLevel}` : `新告警:${item.message},当前 L${item.currentLevel}`;
      } else if (item.currentLevel > previous) {
        message = message ? `${message};${item.message} 升级至 L${item.currentLevel}` : `${item.message} 升级至 L${item.currentLevel}`;
      }
    });
    broadcastLevelsRef.current = new Map(activeAlarms.map((item) => [item.backendEventId || item.id, item.currentLevel]));
    if (message) setBroadcast(`${message} · ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`);
  }, [cappedItems]);

  const handleScroll = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const isAtBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 12;
    const next = updateFollowLatestForScroll(followRef.current, isAtBottom);
    if (next.isFollowing !== followRef.current.isFollowing || next.newEventCount !== followRef.current.newEventCount) {
      followRef.current = next;
      setFollowState(next);
    }
  };

  const resumeFollowing = () => {
    const next = restoreFollowLatest(followRef.current);
    followRef.current = next;
    setFollowState(next);
    scrollToLatest();
  };

  const peakBadge = (level: 2 | 3 | 4, className: string) => {
    const count = level === 2 ? stats.peak2 : level === 3 ? stats.peak3 : stats.peak4;
    return (
      <span className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${count === 0 ? 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-500' : className}`} aria-label={`峰值 L${level} ${count} 条`}>
        L{level} {count}
      </span>
    );
  };

  return (
    <section className="monitoring-alert-queue ops-panel-soft flex h-full min-h-0 flex-col overflow-hidden" aria-label={`${wellName} 实时事件流`}>
      <header className="shrink-0 border-b border-slate-200 px-2.5 pb-2 pt-2 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-1.5">
          <Bell className={`h-4 w-4 shrink-0 ${highestActiveLevel >= 4 ? 'text-red-600 dark:text-red-400' : highestActiveLevel === 3 ? 'text-orange-600 dark:text-orange-400' : 'text-slate-500'}`} aria-hidden="true" />
          <h2 className="shrink-0 text-xs font-semibold text-slate-900 dark:text-slate-100">实时事件流</h2>
          <span className="min-w-0 flex-1 truncate text-[10px] text-slate-500 dark:text-slate-400">{wellName}</span>
          {peakBadge(2, 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200')}
          {peakBadge(3, 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-200')}
          {peakBadge(4, 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200')}
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <div className="flex rounded-md bg-slate-100 p-0.5 dark:bg-slate-900" role="group" aria-label="事件流筛选">
            {FILTERS.map((option) => (
              <button key={option.value} type="button" className={`rounded px-2 py-0.5 text-[9px] transition-colors ${filter === option.value ? 'bg-white font-semibold text-slate-800 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`} aria-pressed={filter === option.value} onClick={() => setFilter(option.value)}>{option.label}</button>
            ))}
          </div>
          <div className="flex min-w-0 items-center gap-1 text-[9px] text-slate-500 dark:text-slate-400">
            <span>观察 {stats.observation}</span>
            <span aria-hidden="true">·</span>
            <span className={`truncate font-medium ${highestActiveLevel >= 4 ? 'text-red-700 dark:text-red-300' : highestActiveLevel === 3 ? 'text-orange-700 dark:text-orange-300' : highestActiveLevel === 2 ? 'text-amber-700 dark:text-amber-300' : ''}`}>
              {highestActiveLevel >= 2 ? `当前最高 L${highestActiveLevel}` : '当前无活动告警'}
            </span>
          </div>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-[9px] text-slate-500 dark:text-slate-400" aria-label="本井本会话事件统计">
          <span>
            进行中 <strong className="font-semibold text-slate-800 dark:text-slate-100">{stats.active}</strong>
            <span aria-hidden="true"> · </span>待确认 <strong className={`font-semibold ${stats.unacknowledged ? 'text-red-600 dark:text-red-300' : 'text-slate-800 dark:text-slate-100'}`}>{stats.unacknowledged}</strong>
            <span aria-hidden="true"> · </span>累计 {stats.total}
            <span aria-hidden="true"> · </span>观察 {stats.observation}
          </span>
          <span className="shrink-0 opacity-75">峰值口径 · 本井本会话</span>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <div ref={viewportRef} className="ops-scroll h-full overflow-y-auto" onScroll={handleScroll}>
          {visibleItems.length === 0 ? (
            <div className="flex items-center justify-center gap-1.5 px-3 py-5 text-[11px] text-slate-500 dark:text-slate-400">
              {cappedItems.length === 0 ? <><Circle className="h-2 w-2 fill-emerald-500 text-emerald-500" aria-hidden="true" />暂无事件 · 持续监测中</> : '当前筛选无事件'}
            </div>
          ) : visibleItems.map((item) => (
            <EventRow key={item.id} item={item} onOpen={item.detailEventId ? () => navigate(`/alerts/${encodeURIComponent(item.detailEventId!)}`, {
              state: { returnTo: '/monitoring', returnLabel: '返回实时监测' },
            }) : undefined} />
          ))}
        </div>
        {overflowCount > 0 ? (
          <div className="shrink-0 border-t border-slate-200 px-3 py-1.5 text-center text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            已保留最近 {MAX_STREAM_ITEMS} 条（更早 {overflowCount} 条见报警管理）
          </div>
        ) : null}
        {!followState.isFollowing && followState.newEventCount > 0 ? (
          <button type="button" className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-slate-900 px-3 py-1 text-[10px] font-semibold text-white shadow-lg dark:bg-slate-100 dark:text-slate-900" onClick={resumeFollowing} aria-label={`滚动到最新的 ${followState.newEventCount} 条事件`}>
            <ArrowDown className="h-3 w-3" aria-hidden="true" />{followState.newEventCount} 条新事件
          </button>
        ) : null}
        <div className="sr-only" role="status" aria-live="polite">{broadcast}</div>
      </div>
    </section>
  );
}
