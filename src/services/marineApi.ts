import {buildGridCoordinates, STUDY_BOUNDS} from '../lib/regions';
import type {MarineCellRaw, MarineDataset, MarineForecastFrame} from '../types/ocean';

interface OpenMeteoMarineEntry {
  latitude: number;
  longitude: number;
  hourly?: {
    time?: string[];
    sea_surface_temperature?: (number | null)[];
    wave_height?: (number | null)[];
    ocean_current_velocity?: (number | null)[];
    ocean_current_direction?: (number | null)[];
  };
}

const MARINE_API_BASE = 'https://marine-api.open-meteo.com/v1/marine';
const BATCH_SIZE = 32;
const TIME_STRIDE = 3; // sample every 3 hours for compact, fast forecast scrubbing

async function fetchMarineBatch(points: {lat: number; lon: number}[]): Promise<OpenMeteoMarineEntry[]> {
  const lats = points.map((p) => p.lat.toFixed(4)).join(',');
  const lons = points.map((p) => p.lon.toFixed(4)).join(',');
  const url =
    `${MARINE_API_BASE}?latitude=${lats}&longitude=${lons}` +
    `&hourly=sea_surface_temperature,wave_height,ocean_current_velocity,ocean_current_direction` +
    `&forecast_days=3&timezone=Asia%2FHo_Chi_Minh&cell_selection=sea`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Open-Meteo Marine trả về mã lỗi ${response.status}`);
  }
  const data = await response.json();
  return Array.isArray(data) ? data : [data];
}

export async function fetchMarineForecast(): Promise<MarineDataset> {
  const gridPoints = buildGridCoordinates(STUDY_BOUNDS);
  const entries: OpenMeteoMarineEntry[] = [];

  for (let i = 0; i < gridPoints.length; i += BATCH_SIZE) {
    const chunk = gridPoints.slice(i, i + BATCH_SIZE);
    const batchResult = await fetchMarineBatch(chunk);
    entries.push(...batchResult);
  }

  const timeRef = entries.find((e) => e.hourly?.time && e.hourly.time.length > 0)?.hourly?.time ?? [];
  if (timeRef.length === 0) {
    throw new Error('Không nhận được chuỗi thời gian dự báo từ Open-Meteo Marine.');
  }

  const sampledIndices: number[] = [];
  for (let t = 0; t < timeRef.length; t += TIME_STRIDE) {
    sampledIndices.push(t);
  }

  const times = sampledIndices.map((idx) => timeRef[idx]);
  const frames: MarineForecastFrame[] = sampledIndices.map((tIdx, frameIdx) => {
    const cells: MarineCellRaw[] = gridPoints.map((pt, pIdx) => {
      const entry = entries[pIdx];
      const h = entry?.hourly;
      const sst = h?.sea_surface_temperature?.[tIdx] ?? null;
      const waveHeight = h?.wave_height?.[tIdx] ?? null;
      const currentVelocity = h?.ocean_current_velocity?.[tIdx] ?? null;
      const currentDirection = h?.ocean_current_direction?.[tIdx] ?? null;

      return {
        lat: pt.lat,
        lon: pt.lon,
        sst: typeof sst === 'number' && Number.isFinite(sst) ? sst : null,
        waveHeight: typeof waveHeight === 'number' && Number.isFinite(waveHeight) ? waveHeight : null,
        // Open-Meteo returns ocean current velocity in km/h or m/s depending on version; default unit is km/h
        currentVelocity:
          typeof currentVelocity === 'number' && Number.isFinite(currentVelocity)
            ? currentVelocity / 3.6
            : null,
        currentDirection:
          typeof currentDirection === 'number' && Number.isFinite(currentDirection)
            ? currentDirection
            : null,
      };
    });

    return {
      time: times[frameIdx],
      cells,
    };
  });

  return {
    times,
    frames,
    fetchedAt: new Date().toISOString(),
    source: 'Open-Meteo Marine',
  };
}
