import assert from 'node:assert/strict';
import test from 'node:test';
import {computeCellFrontP90, geometricMean, parseErddapGridJson, percentile} from './satelliteGrid';

test('parseErddapGridJson parses and sorts SST griddap payload', () => {
  const payload = {
    table: {
      columnNames: ['time', 'latitude', 'longitude', 'analysed_sst'],
      rows: [
        ['2026-12-20T09:00:00Z', 11.0, 109.0, 27.5],
        ['2026-12-20T09:00:00Z', 10.5, 108.5, 26.2],
        ['2026-12-20T09:00:00Z', 10.5, 109.0, 26.8],
        ['2026-12-20T09:00:00Z', 11.0, 108.5, 27.1],
      ],
    },
  };

  const grid = parseErddapGridJson(payload, 'sst', 'jplMURSST41', ['analysed_sst'], '°C');
  assert.deepEqual(grid.lats, [10.5, 11.0]);
  assert.deepEqual(grid.lons, [108.5, 109.0]);
  assert.equal(grid.values[0][0], 26.2);
  assert.equal(grid.values[1][1], 27.5);
});

test('geometricMean and percentile produce expected stats', () => {
  assert.ok(Math.abs((geometricMean([1, 4]) ?? 0) - 2) < 1e-6);
  assert.equal(percentile([1, 2, 3, 4, 5], 90), 4.6);
});

test('computeCellFrontP90 detects sharp gradient', () => {
  const grid = {
    variable: 'sst' as const,
    datasetId: 'test',
    timestamp: '2026-12-20T00:00:00Z',
    lats: [10.0, 10.1, 10.2],
    lons: [108.0, 108.1, 108.2],
    values: [
      [25, 25, 25],
      [26, 26, 26],
      [27, 27, 27],
    ],
    unit: '°C',
    minVal: 25,
    maxVal: 27,
  };
  const p90 = computeCellFrontP90(grid, 10.1, 108.1, 0.25);
  assert.ok(p90 !== null && p90 > 5);
});
