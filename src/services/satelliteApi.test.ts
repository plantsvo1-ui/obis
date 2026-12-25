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
  assert.equal(dev.chlDataset, 'nesdisVHNnoaaSNPPnoaa20chlaGapfilledDaily');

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
  const chlUrl = buildChlorophyllUrl('/erddap', 'nesdisVHNnoaaSNPPnoaa20chlaGapfilledDaily');
  assert.ok(chlUrl.includes('chlor_a'));
  assert.ok(chlUrl.includes('(0.0)'));
});

test('buildChlorophyllUrl defaults to a descending latitude constraint (maxLat before minLat)', () => {
  const url = decodeURIComponent(buildChlorophyllUrl('/erddap', 'x'));
  const maxLatIdx = url.indexOf('(12.75)'); // STUDY_BOUNDS.maxLat + 0.25
  const minLatIdx = url.indexOf('(9.25)'); // STUDY_BOUNDS.minLat - 0.25
  assert.ok(maxLatIdx > -1 && minLatIdx > -1 && maxLatIdx < minLatIdx);

  const ascending = decodeURIComponent(buildChlorophyllUrl('/erddap', 'x', true, false));
  assert.ok(ascending.indexOf('(9.25)') < ascending.indexOf('(12.75)'));
});

test('fetchSatelliteBundle retries chlorophyll across altitude/latitude-order variants and succeeds once the shape matches', async () => {
  const goodTable = {
    table: {
      columnNames: ['time', 'latitude', 'longitude', 'chlor_a'],
      rows: [
        ['2026-12-20T09:00:00Z', 10, 108, 0.3],
        ['2026-12-20T09:00:00Z', 10.05, 108.05, 0.3],
      ],
    },
  };
  const sstTable = {
    table: {
      columnNames: ['time', 'latitude', 'longitude', 'analysed_sst'],
      rows: [
        ['2026-12-20T09:00:00Z', 10, 108, 28.1],
        ['2026-12-20T09:00:00Z', 10.05, 108.05, 28.1],
      ],
    },
  };

  const originalFetch = globalThis.fetch;
  let chlAttempts = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('jplMURSST41')) return new Response(JSON.stringify(sstTable), {status: 200});
    chlAttempts++;
    // Simulate: the dataset only accepts the 3rd variant tried (no altitude, descending lat)
    if (chlAttempts < 3) return new Response('Query error: axis order', {status: 400});
    return new Response(JSON.stringify(goodTable), {status: 200});
  }) as typeof fetch;

  try {
    const bundle = await fetchSatelliteBundle({DEV: true});
    assert.equal(bundle.status, 'ready');
    assert.ok(bundle.chlorophyll);
    assert.equal(chlAttempts, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchSatelliteBundle falls back to the NRT chlorophyll dataset when the science-quality one is "Currently unknown"', async () => {
  const goodTable = {
    table: {
      columnNames: ['time', 'latitude', 'longitude', 'chlor_a'],
      rows: [
        ['2026-12-20T09:00:00Z', 10, 108, 0.3],
        ['2026-12-20T09:00:00Z', 10.05, 108.05, 0.3],
      ],
    },
  };
  const sstTable = {
    table: {
      columnNames: ['time', 'latitude', 'longitude', 'analysed_sst'],
      rows: [
        ['2026-12-20T09:00:00Z', 10, 108, 28.1],
        ['2026-12-20T09:00:00Z', 10.05, 108.05, 28.1],
      ],
    },
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('jplMURSST41')) return new Response(JSON.stringify(sstTable), {status: 200});
    // The configured (first) dataset ID is "Currently unknown" for every axis variant; the
    // fallback dataset ID (the other known chlorophyll product) succeeds on its first try.
    if (url.includes('nesdisVHNnoaaSNPPnoaa20chlaGapfilledDaily') && !url.includes('NRT')) {
      return new Response('{"error": {"code": 404, "message": "Not Found: Currently unknown datasetID"}}', {
        status: 404,
      });
    }
    return new Response(JSON.stringify(goodTable), {status: 200});
  }) as typeof fetch;

  try {
    const bundle = await fetchSatelliteBundle({DEV: true}); // default chlDataset = science-quality
    assert.equal(bundle.status, 'ready');
    assert.ok(bundle.chlorophyll);
    assert.equal(bundle.chlorophyll?.datasetId, 'nesdisVHNnoaaSNPPnoaa20NRTchlaGapfilledDaily');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchSatelliteBundle moves on to the NRT dataset when the first one returns a Cloudflare 522 (origin timeout), not just 400/404', async () => {
  const goodTable = {
    table: {
      columnNames: ['time', 'latitude', 'longitude', 'chlor_a'],
      rows: [
        ['2026-12-20T09:00:00Z', 10, 108, 0.3],
        ['2026-12-20T09:00:00Z', 10.05, 108.05, 0.3],
      ],
    },
  };
  const sstTable = {
    table: {
      columnNames: ['time', 'latitude', 'longitude', 'analysed_sst'],
      rows: [
        ['2026-12-20T09:00:00Z', 10, 108, 28.1],
        ['2026-12-20T09:00:00Z', 10.05, 108.05, 28.1],
      ],
    },
  };

  const originalFetch = globalThis.fetch;
  let scienceQualityAttempts = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('jplMURSST41')) return new Response(JSON.stringify(sstTable), {status: 200});
    // The configured (science-quality) dataset times out upstream on every axis/altitude variant
    // Cloudflare's proxy tries for it, exactly as observed against the real worker.
    if (url.includes('nesdisVHNnoaaSNPPnoaa20chlaGapfilledDaily')) {
      scienceQualityAttempts++;
      return new Response('error code: 522', {status: 522});
    }
    // The NRT sibling responds fine.
    return new Response(JSON.stringify(goodTable), {status: 200});
  }) as typeof fetch;

  try {
    const bundle = await fetchSatelliteBundle({DEV: true});
    assert.equal(bundle.status, 'ready');
    assert.ok(bundle.chlorophyll);
    assert.equal(bundle.chlorophyll?.datasetId, 'nesdisVHNnoaaSNPPnoaa20NRTchlaGapfilledDaily');
    // Exactly one attempt against the broken dataset, not one per axis/altitude variant: a 522
    // means the dataset's path is unreachable, so retrying other shapes against it is pointless.
    assert.equal(scienceQualityAttempts, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('isLikelyCorsError detects browser fetch TypeErrors', () => {
  assert.equal(isLikelyCorsError(new TypeError('Failed to fetch')), true);
  assert.equal(isLikelyCorsError(new Error('HTTP 500')), false);
});
