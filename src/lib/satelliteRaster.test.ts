import assert from 'node:assert/strict';
import test from 'node:test';
import {buildSatelliteRasterBuffer, chlorophyllToColor, sstToColor} from './satelliteRaster';

test('sstToColor maps cool and warm bounds cleanly', () => {
  const cool = sstToColor(23);
  const warm = sstToColor(31);
  assert.equal(cool[3], 210);
  assert.ok(warm[0] > cool[0]);
});

test('chlorophyllToColor uses monotonic log scaling', () => {
  const low = chlorophyllToColor(0.05);
  const high = chlorophyllToColor(5.0);
  assert.ok(high[0] !== low[0] || high[1] !== low[1]);
});

test('buildSatelliteRasterBuffer flips latitudes north-up and leaves nulls transparent', () => {
  const grid = {
    variable: 'sst' as const,
    datasetId: 'test',
    timestamp: '2026-12-20T00:00:00Z',
    lats: [10.0, 10.5],
    lons: [108.0, 108.5],
    values: [
      [25, null],
      [29, 28],
    ],
    unit: '°C',
    minVal: 25,
    maxVal: 29,
  };

  const raster = buildSatelliteRasterBuffer(grid, 200);
  assert.equal(raster.width, 2);
  assert.equal(raster.height, 2);
  // Bottom-right (lat 10.0, lon 108.5) is null -> canvas row 1, col 1 alpha === 0
  const nullPixelAlpha = raster.rgba[(1 * 2 + 1) * 4 + 3];
  assert.equal(nullPixelAlpha, 0);
  // Top-left (lat 10.5, lon 108.0) is 29 -> opaque
  const northWestAlpha = raster.rgba[3];
  assert.equal(northWestAlpha, 200);
});
