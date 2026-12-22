import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChlorophyllUrl,
  buildSstUrl,
  fetchSatelliteBundle,
  isLikelyCorsError,
  resolveErddapConfig,
} from './satelliteApi';

test('resolveErddapConfig works with zero configuration: dev uses the same-origin proxy, prod calls NOAA directly', () => {
  const dev = resolveErddapConfig({DEV: true});
  assert.equal(dev.configured, true);
  assert.equal(dev.baseUrl, '/erddap');
  assert.equal(dev.sstDataset, 'jplMURSST41');
  assert.equal(dev.chlDataset, 'nesdisVHNnoaaSNPPnoaa20NRTchlaGapfilledDaily');

  const prod = resolveErddapConfig({DEV: false});
  assert.equal(prod.configured, true);
  assert.equal(prod.baseUrl, 'https://coastwatch.pfeg.noaa.gov/erddap');

  // An explicit VITE_ERDDAP_BASE always overrides the default, trailing slash trimmed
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

test('fetchSatelliteBundle calls ERDDAP even with zero configuration (no env vars set)', async () => {
  const sampleTable = (variable: 'analysed_sst' | 'chlor_a', value: number) => ({
    table: {
      columnNames: ['time', 'latitude', 'longitude', variable],
      rows: [
        ['2026-12-20T09:00:00Z', 10, 108, value],
        ['2026-12-20T09:00:00Z', 10.05, 108.05, value],
      ],
    },
  });

  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calledUrls.push(url);
    const body = url.includes('jplMURSST41') ? sampleTable('analysed_sst', 28.4) : sampleTable('chlor_a', 0.3);
    return new Response(JSON.stringify(body), {status: 200});
  }) as typeof fetch;

  try {
    const bundle = await fetchSatelliteBundle({}); // no VITE_ERDDAP_* set at all
    assert.equal(bundle.status, 'ready');
    assert.ok(bundle.sst);
    assert.ok(bundle.chlorophyll);
    // readEnv() falls back to {} outside Vite, which resolves to the public NOAA base (DEV undefined)
    assert.ok(calledUrls.every((u) => u.startsWith('https://coastwatch.pfeg.noaa.gov/erddap/griddap/')));
  } finally {
    globalThis.fetch = originalFetch;
  }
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
