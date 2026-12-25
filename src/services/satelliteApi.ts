import {STUDY_BOUNDS} from '../lib/regions';
import {parseErddapGridJson} from '../lib/satelliteGrid';
import type {SatelliteBundle, SatelliteGrid} from '../types/ocean';

export const DEFAULT_SST_DATASET = 'jplMURSST41';
// NOTE: NOAA periodically flags ONE of its two equivalent VIIRS chlorophyll datasets as
// temporarily unavailable while new data loads — this has been observed on both the "science
// quality" and the near-real-time (NRT) sibling, at different times — and ERDDAP reports this
// as a plain HTTP 404 "Currently unknown datasetID" rather than a query error, so no axis/shape
// retry variant can work around it. Both share the same variable/dimensions, so
// fetchSatelliteChlorophyll below tries each dataset ID in turn (not just each axis variant)
// before giving up. "Science quality" is listed first because it has been reliably available
// for longer stretches; if BOTH ever 404 at once, check coastwatch.pfeg.noaa.gov's own dataset
// list for a replacement chlorophyll dataset ID and set VITE_ERDDAP_CHL_DATASET.
// NASA/NOAA permanently decommissioned the Suomi-NPP (S-NPP) satellite on 2026-11-02 (official
// NOAA notice: nesdis.noaa.gov administrative update, "Cessation of Suomi National
// Polar-orbiting Partnership (S-NPP) data ... November 02, 2026"). Both
// "nesdisVHNnoaaSNPPnoaa20...chlaGapfilledDaily" datasets are MERGED S-NPP + NOAA-20 products,
// so losing S-NPP has left that whole product family's processing pipeline unstable (observed:
// stale time_coverage_end, HTTP 404 "Currently unknown datasetID", and Cloudflare 522 origin
// timeouts on both the science-quality and NRT variants, on different days). It is not safe to
// assume NOAA will fully stabilize this particular merged pipeline soon.
// 'nesdisVHNnoaa20chlaDaily' is NOAA's NOAA-20-only VIIRS chlorophyll product (not gap-filled,
// so real cloud gaps rather than statistically reconstructed values, but not entangled with the
// retired satellite), finer native resolution (~4km) and still being actively produced as of
// this writing — tried first for that reason. The gap-filled S-NPP+NOAA-20 datasets are kept as
// later fallbacks since they may still work intermittently and offer gap-filling where valid.
export const DEFAULT_CHL_DATASET = 'nesdisVHNnoaa20chlaDaily';
export const FALLBACK_CHL_DATASETS = [
  'nesdisVHNnoaa20chlaDaily',
  'nesdisVHNnoaaSNPPnoaa20chlaGapfilledDaily',
  'nesdisVHNnoaaSNPPnoaa20NRTchlaGapfilledDaily',
];

interface EnvLike {
  DEV?: boolean;
  VITE_ERDDAP_BASE?: string;
  VITE_ERDDAP_SST_DATASET?: string;
  VITE_ERDDAP_CHL_DATASET?: string;
}

function readEnv(): EnvLike {
  if (typeof import.meta !== 'undefined' && (import.meta as {env?: EnvLike}).env) {
    return (import.meta as {env: EnvLike}).env;
  }
  return {};
}

export interface ErddapConfig {
  baseUrl: string;
  sstDataset: string;
  chlDataset: string;
  configured: boolean;
}

export function resolveErddapConfig(env: EnvLike = readEnv()): ErddapConfig {
  // VITE_ERDDAP_BASE is optional: without it, fall back to the same-origin "/erddap" proxy in
  // dev/preview (see vite.config.ts), or NOAA's public ERDDAP directly in a production build.
  // This is what lets satellite data work out of the box with zero configuration.
  const override = (env.VITE_ERDDAP_BASE ?? '').trim().replace(/\/+$/, '');
  const baseUrl = override || (env.DEV === true ? '/erddap' : 'https://coastwatch.pfeg.noaa.gov/erddap');
  const sstDataset = (env.VITE_ERDDAP_SST_DATASET ?? '').trim() || DEFAULT_SST_DATASET;
  const chlDataset = (env.VITE_ERDDAP_CHL_DATASET ?? '').trim() || DEFAULT_CHL_DATASET;
  const configured = Boolean(baseUrl && sstDataset && chlDataset);

  return {
    baseUrl,
    sstDataset,
    chlDataset,
    configured,
  };
}

export function buildSstUrl(baseUrl: string, datasetId: string): string {
  const minLat = (STUDY_BOUNDS.minLat - 0.25).toFixed(2);
  const maxLat = (STUDY_BOUNDS.maxLat + 0.25).toFixed(2);
  const minLon = (STUDY_BOUNDS.minLon - 0.25).toFixed(2);
  const maxLon = (STUDY_BOUNDS.maxLon + 0.25).toFixed(2);
  // jplMURSST41 native grid is 0.01°, stride 5 samples every 0.05° (~5.5 km) as documented in README
  const query = `analysed_sst[(last)][(${minLat}):5:(${maxLat})][(${minLon}):5:(${maxLon})]`;
  return `${baseUrl}/griddap/${datasetId}.json?${encodeURI(query)}`;
}

export function buildChlorophyllUrl(
  baseUrl: string,
  datasetId: string,
  withAltitude = true,
  descendingLat = true,
): string {
  const minLat = (STUDY_BOUNDS.minLat - 0.25).toFixed(2);
  const maxLat = (STUDY_BOUNDS.maxLat + 0.25).toFixed(2);
  const minLon = (STUDY_BOUNDS.minLon - 0.25).toFixed(2);
  const maxLon = (STUDY_BOUNDS.maxLon + 0.25).toFixed(2);
  const altPart = withAltitude ? '[(0.0)]' : '';
  // ERDDAP requires a constraint's start/stop to follow the axis's own stored direction.
  // NOAA's VIIRS gap-filled chlorophyll dataset stores latitude north-to-south (descending),
  // unlike most SST grids, so the default constraint here must list maxLat before minLat or
  // ERDDAP rejects the request with an HTTP 400 "Query error" on the latitude axis.
  const latPart = descendingLat ? `[(${maxLat}):2:(${minLat})]` : `[(${minLat}):2:(${maxLat})]`;
  // VIIRS gapfilled daily ~4km; stride 2 gives ~9km resolution
  const query = `chlor_a[(last)]${altPart}${latPart}[(${minLon}):2:(${maxLon})]`;
  return `${baseUrl}/griddap/${datasetId}.json?${encodeURI(query)}`;
}

export function isLikelyCorsError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return error.name === 'TypeError' && (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed'));
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 20000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {signal: controller.signal});
    if (!res.ok) {
      throw new Error(`ERDDAP HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSatelliteSst(baseUrl: string, datasetId: string): Promise<SatelliteGrid> {
  const payload = await fetchJsonWithTimeout(buildSstUrl(baseUrl, datasetId));
  return parseErddapGridJson(payload, 'sst', datasetId, ['analysed_sst', 'sst'], '°C');
}

// Tried in order until one succeeds: altitude dimension present/absent, latitude axis
// descending/ascending. The first combination matches NOAA's current VIIRS gap-filled
// dataset; the others are kept as fallbacks in case a swapped-in replacement dataset
// (VITE_ERDDAP_CHL_DATASET) is shaped differently.
const CHL_URL_VARIANTS: Array<[withAltitude: boolean, descendingLat: boolean]> = [
  [true, true],
  [true, false],
  [false, true],
  [false, false],
];

// Global 9km VIIRS griddap requests take noticeably longer than the SST request above
// (observed: well past 15s through a Cloudflare Worker proxy, occasionally returning a
// Cloudflare "522 connection timed out" rather than a normal ERDDAP error), so chlorophyll
// gets its own, longer timeout.
const CHL_FETCH_TIMEOUT_MS = 45000;

async function fetchSatelliteChlorophyll(baseUrl: string, datasetId: string): Promise<SatelliteGrid> {
  // Try the configured dataset first, then fall back to the other known-equivalent dataset ID
  // (see FALLBACK_CHL_DATASETS above) in case NOAA has temporarily flagged the first one as
  // "Currently unknown" — this has happened to either dataset, not just one of them.
  const candidateIds = [datasetId, ...FALLBACK_CHL_DATASETS.filter((id) => id !== datasetId)];

  let lastErr: unknown = null;
  for (const candidateId of candidateIds) {
    for (const [withAltitude, descendingLat] of CHL_URL_VARIANTS) {
      try {
        const payload = await fetchJsonWithTimeout(
          buildChlorophyllUrl(baseUrl, candidateId, withAltitude, descendingLat),
          CHL_FETCH_TIMEOUT_MS,
        );
        return parseErddapGridJson(payload, 'chlorophyll', candidateId, ['chlor_a', 'chlorophyll'], 'mg/m³');
      } catch (err) {
        lastErr = err;
        if (!(err instanceof Error)) throw err;
        // A genuine browser-level network/CORS failure (no HTTP response at all, e.g. a
        // TypeError) would fail identically for every remaining variant and dataset: no point
        // retrying.
        const statusMatch = /^ERDDAP HTTP (\d+)$/.exec(err.message);
        if (!statusMatch) throw err;

        const status = Number(statusMatch[1]);
        if (status === 400 || status === 404) continue; // query-shape/unknown-dataset: try the next axis/altitude variant for this SAME dataset

        // Any other HTTP status — in particular Cloudflare's own 522/520s "connection timed out",
        // observed in practice when NOAA's chlorophyll griddap endpoint is slow or overloaded —
        // means this dataset's path itself is currently unreachable, not that the query shape was
        // wrong. Retrying other axis/altitude variants against the SAME dataset would hit the
        // exact same broken path and only waste time (each attempt can take up to
        // CHL_FETCH_TIMEOUT_MS), so skip straight to the next candidate dataset instead.
        break;
      }
    }
  }
  throw lastErr;
}

export async function fetchSatelliteBundle(env: EnvLike = readEnv()): Promise<SatelliteBundle> {
  const cfg = resolveErddapConfig(env);
  const fetchedAt = new Date().toISOString();

  // Skip ERDDAP silently when any of the 3 required env vars is missing or empty
  if (!cfg.configured) {
    return {
      sst: null,
      chlorophyll: null,
      fetchedAt,
      status: 'unconfigured',
      errorMessage:
        'Chưa cấu hình đầy đủ biến môi trường ERDDAP — đang dùng dữ liệu dự báo mô hình Open-Meteo Marine.',
      isCorsBlocked: false,
    };
  }

  const [sstRes, chlRes] = await Promise.allSettled([
    fetchSatelliteSst(cfg.baseUrl, cfg.sstDataset),
    fetchSatelliteChlorophyll(cfg.baseUrl, cfg.chlDataset),
  ]);

  const sst = sstRes.status === 'fulfilled' ? sstRes.value : null;
  const chlorophyll = chlRes.status === 'fulfilled' ? chlRes.value : null;

  if (sst && chlorophyll) {
    return {
      sst,
      chlorophyll,
      fetchedAt,
      status: 'ready',
      errorMessage: null,
      isCorsBlocked: false,
    };
  }

  const firstError =
    sstRes.status === 'rejected'
      ? sstRes.reason
      : chlRes.status === 'rejected'
        ? chlRes.reason
        : null;
  const cors = isLikelyCorsError(firstError);

  if (sst || chlorophyll) {
    return {
      sst,
      chlorophyll,
      fetchedAt,
      status: 'partial',
      errorMessage: cors
        ? 'Một lớp vệ tinh bị trình duyệt chặn truy cập chéo nguồn (CORS).'
        : `Chỉ tải được ${sst ? 'SST vệ tinh' : 'Chlorophyll-a vệ tinh'}; lớp còn lại tạm dùng mô hình.`,
      isCorsBlocked: cors,
    };
  }

  return {
    sst: null,
    chlorophyll: null,
    fetchedAt,
    status: 'error',
    errorMessage: cors
      ? 'Trình duyệt chặn truy cập chéo nguồn (CORS) tới NOAA ERDDAP — đang dùng dữ liệu mô hình.'
      : 'Chưa thể kết nối NOAA CoastWatch ERDDAP — ứng dụng tự động dùng dữ liệu mô hình Open-Meteo.',
    isCorsBlocked: cors,
  };
}
