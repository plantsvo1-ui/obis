import type {SatelliteGrid} from '../types/ocean';

interface ErddapTableResponse {
  table: {
    columnNames: string[];
    rows: (string | number | null)[][];
  };
}

/**
 * Parse an ERDDAP griddap JSON response into a 2D row-major grid sorted
 * by ascending latitude and longitude.
 */
export function parseErddapGridJson(
  payload: unknown,
  variable: 'sst' | 'chlorophyll',
  datasetId: string,
  valueColumnCandidates: string[],
  unit: string,
): SatelliteGrid {
  const table = (payload as ErddapTableResponse | null)?.table;
  if (!table || !Array.isArray(table.columnNames) || !Array.isArray(table.rows)) {
    throw new Error('Phản hồi ERDDAP không đúng định dạng bảng griddap JSON.');
  }

  const cols = table.columnNames.map((c) => c.toLowerCase());
  const timeIdx = cols.indexOf('time');
  const latIdx = cols.indexOf('latitude');
  const lonIdx = cols.indexOf('longitude');
  const valIdx = valueColumnCandidates
    .map((name) => cols.indexOf(name.toLowerCase()))
    .find((idx) => idx >= 0);

  if (latIdx < 0 || lonIdx < 0 || valIdx === undefined || valIdx < 0) {
    throw new Error(`Thiếu cột dữ liệu bắt buộc (${valueColumnCandidates.join('/')}) từ ERDDAP.`);
  }

  const latSet = new Set<number>();
  const lonSet = new Set<number>();
  const lookup = new Map<string, number>();
  let timestamp = '';
  let minVal = Number.POSITIVE_INFINITY;
  let maxVal = Number.NEGATIVE_INFINITY;

  for (const row of table.rows) {
    const lat = Number(row[latIdx]);
    const lon = Number(row[lonIdx]);
    const rawVal = row[valIdx];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    latSet.add(lat);
    lonSet.add(lon);
    if (!timestamp && timeIdx >= 0 && typeof row[timeIdx] === 'string') {
      timestamp = row[timeIdx];
    }
    const val = rawVal === null || rawVal === undefined ? NaN : Number(rawVal);
    if (Number.isFinite(val)) {
      // Filter physically implausible values
      if (variable === 'chlorophyll' && val <= 0) continue;
      if (variable === 'sst' && (val < -2 || val > 45)) continue;
      lookup.set(`${lat}|${lon}`, val);
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }
  }

  const lats = Array.from(latSet).sort((a, b) => a - b);
  const lons = Array.from(lonSet).sort((a, b) => a - b);

  const values: (number | null)[][] = lats.map((lat) =>
    lons.map((lon) => {
      const v = lookup.get(`${lat}|${lon}`);
      return v === undefined ? null : v;
    }),
  );

  return {
    variable,
    datasetId,
    timestamp: timestamp || new Date().toISOString(),
    lats,
    lons,
    values,
    unit,
    minVal: Number.isFinite(minVal) ? minVal : 0,
    maxVal: Number.isFinite(maxVal) ? maxVal : 1,
  };
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) return sorted[lower];
  const weight = rank - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

export function geometricMean(values: number[]): number | null {
  const positives = values.filter((v) => Number.isFinite(v) && v > 0);
  if (positives.length === 0) return null;
  const logSum = positives.reduce((acc, v) => acc + Math.log(v), 0);
  return Math.exp(logSum / positives.length);
}

/**
 * Sample satellite pixels within a cell bounding box centered at (centerLat, centerLon).
 */
export function sampleCellValues(
  grid: SatelliteGrid,
  centerLat: number,
  centerLon: number,
  halfStep: number,
): number[] {
  const results: number[] = [];
  const minLat = centerLat - halfStep;
  const maxLat = centerLat + halfStep;
  const minLon = centerLon - halfStep;
  const maxLon = centerLon + halfStep;

  for (let i = 0; i < grid.lats.length; i++) {
    const lat = grid.lats[i];
    if (lat < minLat || lat > maxLat) continue;
    for (let j = 0; j < grid.lons.length; j++) {
      const lon = grid.lons[j];
      if (lon < minLon || lon > maxLon) continue;
      const val = grid.values[i][j];
      if (val !== null && Number.isFinite(val)) {
        results.push(val);
      }
    }
  }
  return results;
}

/**
 * Compute thermal front gradient (°C per 100 km) at native satellite resolution
 * and return the 90th percentile inside the cell so narrow fronts are preserved.
 */
export function computeCellFrontP90(
  grid: SatelliteGrid,
  centerLat: number,
  centerLon: number,
  halfStep: number,
): number | null {
  const gradients: number[] = [];
  const minLat = centerLat - halfStep;
  const maxLat = centerLat + halfStep;
  const minLon = centerLon - halfStep;
  const maxLon = centerLon + halfStep;

  for (let i = 1; i < grid.lats.length - 1; i++) {
    const lat = grid.lats[i];
    if (lat < minLat || lat > maxLat) continue;
    const dLatDeg = grid.lats[i + 1] - grid.lats[i - 1];
    const dyKm = dLatDeg * 111.32;
    if (dyKm <= 0) continue;

    for (let j = 1; j < grid.lons.length - 1; j++) {
      const lon = grid.lons[j];
      if (lon < minLon || lon > maxLon) continue;
      const south = grid.values[i - 1][j];
      const north = grid.values[i + 1][j];
      const west = grid.values[i][j - 1];
      const east = grid.values[i][j + 1];
      if (south === null || north === null || west === null || east === null) continue;

      const dLonDeg = grid.lons[j + 1] - grid.lons[j - 1];
      const dxKm = dLonDeg * 111.32 * Math.cos((lat * Math.PI) / 180);
      if (dxKm <= 0) continue;

      const gx = (east - west) / dxKm;
      const gy = (north - south) / dyKm;
      // Scale to °C per 100 km for readable values
      gradients.push(Math.hypot(gx, gy) * 100);
    }
  }

  if (gradients.length === 0) return null;
  return percentile(gradients, 90);
}
