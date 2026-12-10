import assert from 'node:assert/strict';
import test from 'node:test';
import { displayedKickProbability, displayedRiskIndex, kickProbabilityCurve, readKickProbability } from './kickProbability.ts';

test('only valid calibrated fractions contribute values, including real zero', () => {
  assert.equal(readKickProbability(0), 0);
  assert.equal(readKickProbability(1, 'Validated'), 1);
  assert.equal(readKickProbability(0.4, 'NotCalibrated'), null);
  assert.equal(readKickProbability(80), null);
  assert.equal(readKickProbability(null), null);
});

test('the risk-index measure uses its own scale and cannot create a calibrated probability', () => {
  const point = {at:0,level:2,riskIndex:64};
  assert.equal(displayedRiskIndex(point), 64);
  assert.equal(displayedKickProbability(point), null);
  assert.equal(kickProbabilityCurve([point,{at:2000,level:0,riskIndex:0}],0,2000,'risk').path, 'M 62.6 0 L 5 100');
});

test('normal assessed frames have a zero display baseline without zeroing affected or unknown frames', () => {
  assert.equal(displayedKickProbability({level:0,eventState:'normal'}), 0);
  assert.equal(displayedKickProbability({level:0,eventState:'normal',kickProbability:.08}), .08);
  assert.equal(displayedKickProbability({level:0,eventId:'incident',eventState:'recovery'}), null);
  assert.equal(displayedKickProbability({level:0,eventState:'hold'}), null);
  assert.equal(displayedKickProbability({level:2}), null);
  assert.equal(displayedKickProbability({level:null,eventState:'normal'}), null);
  assert.equal(kickProbabilityCurve([{at:0,level:0},{at:2000,level:0}],0,2000).path, 'M 5 0 L 5 100');
});

test('missing samples and telemetry gaps break probability lines', () => {
  const curve = kickProbabilityCurve([
    { at:0, kickProbability:0 }, { at:10_000, kickProbability:.5 },
    { at:20_000 }, { at:30_000, kickProbability:1 }, { at:100_000, kickProbability:.25 },
  ], 0, 100_000);
  assert.equal(curve.path, 'M 5 0 L 50 10');
  assert.deepEqual(curve.isolated.map(({x,y})=>({x,y})), [{x:95,y:30},{x:27.5,y:100}]);
});
