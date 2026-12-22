import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildColorScaleLegend,
  classifySeaHazard,
  computeWeightedTotal,
  detectThermalFrontEdges,
  getChlorophyllRange,
  getDisplayStyleForCell,
  getScoreColor,
  PFZ_COLORS,
  resolveEffectiveWeights,
  scoreBellCurve,
  scorePfzGrid,
  scoreThermalFront,
  scoreWaveSafety,
  THERMAL_FRONT_GRADIENT_THRESHOLD,
} from './pfzEngine';

test('getChlorophyllRange returns species ranges', () => {
  const tuna = getChlorophyllRange('tuna');
  const anchovy = getChlorophyllRange('anchovy');
  assert.ok(tuna.max < anchovy.max);
});

test('scoreBellCurve peaks at midpoint without a flat 100% plateau across the whole range', () => {
  const range = {min: 25.5, max: 29.0};
  const centerScore = scoreBellCurve(27.25, range);
  const edgeScore = scoreBellCurve(29.0, range);
  assert.equal(centerScore, 100);
  assert.ok(edgeScore !== null && edgeScore < 75);
});

test('resolveEffectiveWeights redistributes proportionally and strictly sums to 1.0', () => {
  const satW = resolveEffectiveWeights(
    {sst: 80, front: 60, chlorophyll: 70, current: 50, safety: 90},
    true,
  );
  const satSum = satW.sst + satW.front + satW.chlorophyll + satW.current + satW.safety;
  assert.ok(Math.abs(satSum - 1) < 1e-9);
  assert.equal(satW.chlorophyll, 0.25);

  const noChlW = resolveEffectiveWeights(
    {sst: 80, front: 60, chlorophyll: null, current: 50, safety: 90},
    false,
  );
  const noChlSum = noChlW.sst + noChlW.front + noChlW.chlorophyll + noChlW.current + noChlW.safety;
  assert.ok(Math.abs(noChlSum - 1) < 1e-9);
  assert.equal(noChlW.chlorophyll, 0);
  assert.ok(Math.abs(noChlW.sst - 1 / 3) < 1e-6);
  assert.ok(Math.abs(noChlW.front - 1 / 3) < 1e-6);
  assert.ok(Math.abs(noChlW.current - 0.2) < 1e-6);
  assert.ok(Math.abs(noChlW.safety - 0.1 / 0.75) < 1e-6);
});

test('computeWeightedTotal matches satellite and proportionally redistributed weights', () => {
  const satTotal = computeWeightedTotal(
    {sst: 100, front: 80, chlorophyll: 60, current: 40, safety: 100},
    true,
  );
  // 25 + 20 + 15 + 6 + 10 = 76
  assert.equal(satTotal, 76);

  const noChlTotal = computeWeightedTotal(
    {sst: 100, front: 80, chlorophyll: null, current: 40, safety: 100},
    true,
  );
  // (25 + 20 + 6 + 10) / 0.75 = 61 / 0.75 = 81.33 -> 81
  assert.equal(noChlTotal, 81);
});

test('scorePfzGrid redistributes weights honestly when chlorophyll pixels are missing', () => {
  const cells = [
    {lat: 10.5, lon: 108.5, sst: 27.0, waveHeight: 1.0, currentVelocity: 0.5, currentDirection: 90},
  ];
  const scored = scorePfzGrid(cells, {
    species: 'all',
    useSatellite: true,
    satSst: null,
    satChl: null,
  });
  assert.equal(scored.length, 1);
  assert.equal(scored[0].usedSatelliteWeights, false);
  assert.equal(scored[0].breakdown.chlorophyll, null);
  const w = scored[0].weights;
  assert.ok(Math.abs(w.sst + w.front + w.chlorophyll + w.current + w.safety - 1) < 1e-9);
});

test('5-stop color palette and relative legend never mutate underlying numeric score', () => {
  assert.equal(getScoreColor(25), PFZ_COLORS.veryLow);
  assert.equal(getScoreColor(50), PFZ_COLORS.lowMed);
  assert.equal(getScoreColor(68), PFZ_COLORS.moderate);
  assert.equal(getScoreColor(80), PFZ_COLORS.high);
  assert.equal(getScoreColor(92), PFZ_COLORS.veryHigh);

  const scores = [30, 40, 45, 50, 55, 60];
  const absLegend = buildColorScaleLegend(scores, 'absolute');
  assert.equal(absLegend.stops[0].min, 0);
  assert.equal(absLegend.stops[4].max, 100);

  const relLegend = buildColorScaleLegend(scores, 'relative');
  assert.equal(relLegend.minScore, 30);
  assert.equal(relLegend.maxScore, 60);
  const lowStyle = getDisplayStyleForCell(30, relLegend, false);
  const highStyle = getDisplayStyleForCell(60, relLegend, false);
  assert.equal(lowStyle.color, PFZ_COLORS.veryLow);
  assert.equal(lowStyle.fillOpacity, 0.25);
  assert.equal(highStyle.color, PFZ_COLORS.veryHigh);
});

test('detectThermalFrontEdges identifies warm-cold shared borders and ignores land/missing cells', () => {
  assert.equal(scoreThermalFront(THERMAL_FRONT_GRADIENT_THRESHOLD), 60);

  const raw = [
    {lat: 10.5, lon: 108.0, sst: 29.2, waveHeight: 1.0, currentVelocity: 0.4, currentDirection: 90},
    {lat: 10.5, lon: 108.5, sst: 27.9, waveHeight: 1.0, currentVelocity: 0.4, currentDirection: 90},
    {lat: 11.0, lon: 108.0, sst: 29.0, waveHeight: 1.0, currentVelocity: 0.4, currentDirection: 90},
    // Land / missing cell
    {lat: 11.0, lon: 108.5, sst: null, waveHeight: null, currentVelocity: null, currentDirection: null},
  ];
  const cells = scorePfzGrid(raw, {species: 'all', useSatellite: false});
  const edges = detectThermalFrontEdges(cells);

  // Only the 108.0 <-> 108.5 pair has ΔSST = 1.3°C (~2.38 °C/100km); 29.2 vs 29.0 is weak; null neighbor ignored
  assert.equal(edges.length, 1);
  assert.equal(edges[0].warmSst, 29.2);
  assert.equal(edges[0].coldSst, 27.9);
  assert.equal(edges[0].orientation, 'vertical');
  assert.ok(edges[0].gradientCPer100Km >= THERMAL_FRONT_GRADIENT_THRESHOLD);
});

test('classifySeaHazard aligns strictly with wave/current thresholds and scoreWaveSafety', () => {
  assert.equal(classifySeaHazard(1.2, 0.5).level, 'safe');
  assert.equal(classifySeaHazard(null, null).level, 'safe');

  // Wave-only danger & caution
  const waveDanger = classifySeaHazard(3.2, 0.3);
  assert.equal(waveDanger.level, 'danger');
  assert.ok((scoreWaveSafety(3.2) ?? 100) <= 19);

  const waveCaution = classifySeaHazard(2.4, 0.3);
  assert.equal(waveCaution.level, 'caution');
  assert.ok((scoreWaveSafety(2.4) ?? 100) < 50);

  // Current-only danger & caution
  assert.equal(classifySeaHazard(0.8, 1.6).level, 'danger');
  assert.equal(classifySeaHazard(0.8, 1.2).level, 'caution');
});
