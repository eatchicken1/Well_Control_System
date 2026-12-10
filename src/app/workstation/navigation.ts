import { shallowRef } from 'vue';

export type Page = 'overview'|'monitoring'|'analysis'|'alarms'|'event'|'wells'|'well'|'baseline'|'wellbore'|'settings';
const paths: Record<string,Page> = {
  '/':'overview','/monitoring':'monitoring','/analysis':'monitoring','/history':'monitoring','/alerts':'alarms',
  '/well-management':'wells','/baseline':'baseline','/wellbore-preview':'wellbore',
  '/monitoring/wellbore-status':'wellbore','/settings':'settings',
};
const pages = new Set<Page>([...Object.values(paths),'event','well']);
function readLocation() {
  const [hashPage, search] = location.hash.slice(1).split('?',2);
  const params = new URLSearchParams(search ?? location.search);
  const [alertId, wellId] = [
    location.pathname.match(/^\/alerts\/([^/]+)$/)?.[1],
    location.pathname.match(/^\/well-management\/(\d+)\/?$/)?.[1],
  ];
  if (alertId && !params.has('id')) {
    try { params.set('id',decodeURIComponent(alertId)); }
    catch { params.set('id',alertId); }
  }
  if (wellId && !params.has('id')) params.set('id',wellId);
  if (hashPage === 'history' || location.pathname === '/history' && !hashPage) params.set('mode','replay');
  const page = hashPage === 'history' || hashPage === 'analysis' ? 'monitoring' : hashPage === 'engineering' ? 'well'
    : pages.has(hashPage as Page) ? hashPage as Page : alertId ? 'event' : wellId ? 'well' : paths[location.pathname] ?? 'overview';
  return { page, params };
}
export const route = shallowRef(readLocation());
export function syncRoute() {
  const next=readLocation();
  if(next.page!==route.value.page || next.params.toString()!==route.value.params.toString()) route.value=next;
}
export function pageHref(page:Page, params?:Record<string,string>) {
  const search=new URLSearchParams(params);
  return '#'+(page==='analysis' ? 'monitoring' : page)+(search.size ? '?'+search : '');
}
export function go(page:Page, params?:Record<string,string>, replace=false) {
  // The application uses one document and keeps legacy path bookmarks valid.
  const url='/'+pageHref(page,params);
  if (replace) history.replaceState(null,'',url);
  else history.pushState(null,'',url);
  syncRoute();
}
export function openWarningWindow(wellId:string,event:string,review:string,time:string,page:'monitoring'|'analysis'='monitoring',signal?:string) {
  go(page,{wellId,event,review,time,mode:'replay',archive:'1',window:'event',...(signal ? {signal} : {})});
}
