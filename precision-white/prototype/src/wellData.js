export const liveWells = [
 {id:'J001',region:'川南 · 龙马溪组',depth:2814,bit:2814,operation:'钻进',level:2,pit:102.1,delta:4.1,inlet:52.2,outlet:42.5,pressure:22.2,casing:0,gas:3.4,updated:'1 秒前',reason:'池体积持续增加'},
 {id:'丰深1',region:'川南 · 飞仙关组',depth:6274,bit:6270,operation:'循环',level:1,pit:98.6,delta:.2,inlet:48.6,outlet:39.2,pressure:20.8,casing:0,gas:1.8,updated:'2 秒前',reason:'压力短时偏离'},
 {id:'呼东1',region:'准噶尔 · 白垩系',depth:6853,bit:6853,operation:'钻进',level:0,pit:101.6,delta:.1,inlet:46.8,outlet:37.6,pressure:19.4,casing:0,gas:1.2,updated:'1 秒前',reason:'当前无活动报警'},
 {id:'鹰溪019-H9',region:'川南 · 灯影组',depth:6660,bit:6652,operation:'停泵',level:0,pit:104.6,delta:0,inlet:0,outlet:1.2,pressure:.2,casing:0,gas:.4,updated:'3 秒前',reason:'当前无活动报警'}
];
export function wellChartGroups(groups,well) {
 const values={'入口流量':well.inlet,'出口流量':well.outlet,'总池体积':well.pit,'立管压力':well.pressure,'套管压力':well.casing,'全烃':well.gas};
 return groups.map(g=>({...g,series:g.series.map(s=>s.name in values?{...s,v:values[s.name],base:s.name==='总池体积'?well.pit-well.delta:well.operation==='停泵'?values[s.name]:s.base*values[s.name]/(s.v||1),range:s.name==='总池体积'&&well.id!=='J001'?[Math.floor(well.pit-6),Math.ceil(well.pit+4)]:s.range}:s)}));
}
