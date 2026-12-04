type Page = 'monitoring' | 'analysis';

type Context = {
  wellId?: string;
  time?: string;
  eventId?: string;
  signal?: string;
  eventWindow?: boolean;
};

export function readRoute(hash: string): Context & { page: Page } {
  const [path, query] = hash.split('?', 2);
  const params = new URLSearchParams(query);
  return {
    page: path === '#/well-analysis' ? 'analysis' : 'monitoring',
    wellId: params.get('wellId') ?? undefined,
    time: params.get('time') ?? undefined,
    eventId: params.get('eventId') ?? undefined,
    signal: params.get('signal') ?? undefined,
    eventWindow: params.get('window') === 'event',
  };
}

export function workstationHref(page: Page, context: Context) {
  const query = new URLSearchParams();
  if (context.wellId) query.set('wellId', context.wellId);
  if (context.time) query.set('time', context.time);
  if (context.eventId) query.set('eventId', context.eventId);
  if (context.signal) query.set('signal', context.signal);
  if (context.eventWindow) query.set('window', 'event');
  return `#/well-${page}${query.size ? `?${query}` : ''}`;
}
