import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChlorophyllUrl,
  buildSstUrl,
  fetchSatelliteBundle,
  isLikelyCorsError,
  resolveErddapConfig,
} from './satelliteApi';

test('resolveErddapConfig requires all 3 VITE_ERDDAP_* variables and trims trailing slash', () => {
  assert.equal(resolveErddapConfig({DEV: true}).configured, false);
  assert.equal(
    resolveErddapConfig({
      VITE_ERDDAP_BASE: '/erddap',
      VITE_ERDDAP_SST_DATASET: 'jplMURSST41',
      VITE_ERDDAP_CHL_DATASET: '   ',
    }).configured,
    false,
  );

  const fullCfg = resolveErddapConfig({
    DEV: false,
    VITE_ERDDAP_BASE: '/custom-erddap/',
    VITE_ERDDAP_SST_DATASET: 'mySst',
    VITE_ERDDAP_CHL_DATASET: 'myChl',
  });
  assert.equal(fullCfg.configured, true);
  assert.equal(fullCfg.baseUrl, '/custom-erddap');
  assert.equal(fullCfg.sstDataset, 'mySst');
  assert.equal(fullCfg.chlDataset, 'myChl');
});

test('fetchSatelliteBundle skips ERDDAP silently when env vars are unset', async () => {
  const bundle = await fetchSatelliteBundle({});
  assert.equal(bundle.status, 'unconfigured');
  assert.equal(bundle.sst, null);
  assert.equal(bundle.chlorophyll, null);
  assert.equal(bundle.isCorsBlocked, false);
  assert.ok(bundle.errorMessage?.includes('Open-Meteo Marine'));
});

test('buildSstUrl and buildChlorophyllUrl include griddap json paths', () => {
  const sstUrl = buildSstUrl('/erddap', 'jplMURSST41');
  assert.ok(sstUrl.startsWith('/erddap/griddap/jplMURSST41.json?'));
  const chlUrl = buildChlorophyllUrl('/erddap', 'nesdisVHNnoaaSNPPnoaa20NRTchlaGapfilledDaily', true);
  assert.ok(chlUrl.includes('chlor_a'));
  assert.ok(chlUrl.includes('(0.0)'));
});

test('isLikelyCorsError detects browser fetch TypeErrors', () => {
  assert.equal(isLikelyCorsError(new TypeError('Failed to fetch')), true);
  assert.equal(isLikelyCorsError(new Error('HTTP 500')), false);
});
