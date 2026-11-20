import test from 'node:test';
import assert from 'node:assert/strict';
import * as echarts from 'echarts';
import { stableNiceExtent } from '../src/chartAxis.js';

test('a narrow fractional pit-volume range renders with ECharts development assertions enabled', () => {
  const values = Array.from({length:31},(_,i) => 100 + Math.sin((5+i/6)*.2));
  const [min,max] = stableNiceExtent(Math.min(...values)-.15,Math.max(...values)+.15,.1);
  assert.equal(min,100.6); assert.equal(max,101.2);
  assert.ok(values.every(value => value >= min && value <= max));
  const chart = echarts.init(null,null,{renderer:'svg',ssr:true,width:300,height:400});
  try {
    assert.doesNotThrow(() => chart.setOption({xAxis:{type:'value',min,max,splitNumber:4},yAxis:{type:'value',min:0,max:30,inverse:true},series:[{type:'line',data:values.map((value,i)=>[value,i/6]),showSymbol:false}]}));
    assert.match(chart.renderToSVGString(), /<path/);
  } finally { chart.dispose(); }
});

test('fractional snapped bounds contain the inputs at different decimal scales', () => {
  for (const [low,high,step] of [[0.1234,0.1261,.001],[99.91,100.19,.05],[-1.234,-1.111,.025],[1200.1,1201.9,.25]]) {
    const [min,max]=stableNiceExtent(low,high,step);
    assert.ok(Number.isFinite(min) && Number.isFinite(max) && min < max);
    assert.ok(min <= low && max >= high);
  }
});
