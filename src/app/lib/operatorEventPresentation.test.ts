import assert from 'node:assert/strict';
import test from 'node:test';
import { operatorEventPresentation } from './operatorEventPresentation.ts';

test('PascalCase replay evidence preserves zero readings, units, and observation time', () => {
  const observationTime = '2025-08-25T04:53:57+08:00';
  const presentation = operatorEventPresentation({ Warning: { Presentation: {
    SuggestedAction:'核对现场记录',
    Comparisons:[{
      Channel:'outlet_flow', Parameter:'出口流量', Unit:'%', ObservationTime:observationTime,
      Retained:true, ReferenceValue:0, ObservedValue:8.2, Change:8.2,
    }],
  } } }, 2);
  const [comparison] = presentation.comparisons ?? [];
  assert.equal(presentation.suggestedAction, '核对现场记录');
  assert.deepEqual([comparison.channel,comparison.observationTime,comparison.unit,comparison.retained,comparison.referenceValue,comparison.change],
    ['outlet_flow',observationTime,'%',true,0,8.2]);
});

/**
 * The realtime SSE frames are serialized by the backend with
 * `System.Text.Json` defaults (PascalCase), while every MVC endpoint answers in
 * camelCase. Both spellings must project to the same operator wording, otherwise
 * the live event queue silently degrades to the placeholder sentence.
 */
const camelFrame = {
  advisoryLevel: 'L3',
  publicLevel: 3,
  eventTitle: 'L3：总池体积持续增加',
  physicalDescription: '总池体积在 5 分钟内由 120.0 m³ 增加至 123.4 m³；立压同步下降。请结合泵冲、作业状态和现场液位复核。',
  primaryParameter: '总池体积持续增加',
  abnormalParameters: ['总池体积持续增加'],
  eventPresentation: {
    title: 'L3：总池体积持续增加',
    description: '总池体积在 5 分钟内由 120.0 m³ 增加至 123.4 m³；立压同步下降。请结合泵冲、作业状态和现场液位复核。',
    primaryParameter: '总池体积持续增加',
    abnormalParameters: ['总池体积持续增加'],
    physicalFacts: ['总池体积在 5 分钟内由 120.0 m³ 增加至 123.4 m³'],
  },
};

const pascalFrame = {
  AdvisoryLevel: 'L3',
  PublicLevel: 3,
  EventTitle: 'L3：总池体积持续增加',
  PhysicalDescription: '总池体积在 5 分钟内由 120.0 m³ 增加至 123.4 m³；立压同步下降。请结合泵冲、作业状态和现场液位复核。',
  PrimaryParameter: '总池体积持续增加',
  AbnormalParameters: ['总池体积持续增加'],
  EventPresentation: {
    Title: 'L3：总池体积持续增加',
    Description: '总池体积在 5 分钟内由 120.0 m³ 增加至 123.4 m³；立压同步下降。请结合泵冲、作业状态和现场液位复核。',
    PrimaryParameter: '总池体积持续增加',
    AbnormalParameters: ['总池体积持续增加'],
    PhysicalFacts: ['总池体积在 5 分钟内由 120.0 m³ 增加至 123.4 m³'],
  },
};

test('camelCase frame keeps the backend operator title', () => {
  const presentation = operatorEventPresentation(camelFrame, 3);
  assert.equal(presentation.title, '总池体积持续增加');
  assert.ok(!presentation.title.startsWith('发现'));
});

test('PascalCase SSE frame projects the same title as camelCase', () => {
  const camel = operatorEventPresentation(camelFrame, 3);
  const pascal = operatorEventPresentation(pascalFrame, 3);
  assert.equal(pascal.title, camel.title);
  assert.equal(pascal.title, '总池体积持续增加');
  assert.equal(pascal.description, camel.description);
  assert.equal(pascal.description.startsWith('发现'), false);
  assert.deepEqual(pascal.abnormalParameters, camel.abnormalParameters);
});

test('PascalCase frame reads abnormal parameters from the nested presentation', () => {
  const presentation = operatorEventPresentation({
    ...pascalFrame,
    EventPresentation: {
      ...pascalFrame.EventPresentation,
      Title: '',
      AbnormalParameters: ['立压低于同工况参考', '总池体积持续增加'],
    },
  }, 3);
  // Both channels are projected into operator wording; before the naming-policy
  // fix the nested array was invisible and this collapsed to the generic sentence.
  assert.deepEqual(presentation.abnormalParameters, ['总池体积持续增加', '立压低于同工况参考']);
  assert.equal(presentation.abnormalParameters.includes('立压、出口流量或总池体积测量异常'), false);
});

test('PascalCase L0 frame stays calm and fabricates no parameters', () => {
  const presentation = operatorEventPresentation({
    AdvisoryLevel: 'L0',
    PublicLevel: 0,
    EventPresentation: {
      Title: 'L0：当前未发现需提示的参数异常',
      Description: '当前未发现需要提示的参数异常，系统继续监测立压、出口流量、总池体积等关键参数。',
      PrimaryParameter: '',
      AbnormalParameters: [],
      PhysicalFacts: [],
    },
  }, 0);
  assert.equal(presentation.title, '当前未发现需提示的参数异常');
  assert.deepEqual(presentation.abnormalParameters, []);
  assert.equal(presentation.primaryParameter, '');
  assert.notEqual(presentation.description, '持续监测中，当前未发现需提示的参数异常。');
});

test('a frame without any presentation still degrades to the generic sentence', () => {
  const presentation = operatorEventPresentation({ AdvisoryLevel: 'L2', PublicLevel: 2 }, 2);
  assert.ok(presentation.title.length > 0);
  assert.ok(presentation.abnormalParameters.length > 0);
});

test('public parameter directions, outlet semantics and measured facts survive normalization', () => {
  const presentation = operatorEventPresentation({ eventPresentation: {
    title: 'L2：出口挡板开度持续升高', abnormalParameters: ['出口挡板开度持续升高'],
    physicalFacts: ['出口挡板开度由 20% 升至 32%，持续 90 秒'],
  } }, 2);
  assert.equal(presentation.title, '出口挡板开度持续升高');
  assert.deepEqual(presentation.abnormalParameters, ['出口挡板开度持续升高']);
  assert.deepEqual(presentation.physicalFacts, ['出口挡板开度由 20% 升至 32%，持续 90 秒']);
});

test('a residual kind alone does not become a continuing measured rise', () => {
  const presentation = operatorEventPresentation({ publicLevel: 2, primarySignal: 'OutletIncreaseResidual',
    activeSignals: ['OutletIncreaseResidual', 'PitIncreaseResidual'] }, 2);
  assert.match(presentation.title, /出口流量偏高/);
  assert.doesNotMatch(presentation.title + presentation.description, /持续升高|持续增加/);
});

test('local reference wording and observation facts survive the event adapter', () => {
  const presentation = operatorEventPresentation({ eventPresentation: {
    title: 'L1：立压短时下降', primaryParameter: '立压短时下降', abnormalParameters: ['立压短时下降'],
    description: '立压观测值8.3MPa，较短时参考低0.86MPa。',
  } }, 1);
  assert.equal(presentation.title, '立压短时下降');
  assert.match(presentation.description, /0\.86MPa/);
  assert.doesNotMatch(presentation.description, /同工况|持续/);
});
