import type {SatelliteGrid} from '../types/ocean';

export type RgbaColor = [number, number, number, number];

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function interpolateStops(t: number, stops: [number, [number, number, number]][]): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const localT = (clamped - t0) / (t1 - t0 || 1);
      return [lerp(c0[0], c1[0], localT), lerp(c0[1], c1[1], localT), lerp(c0[2], c1[2], localT)];
    }
  }
  return stops[stops.length - 1][1];
}

const SST_STOPS: [number, [number, number, number]][] = [
  [0.0, [30, 58, 138]],   // 23°C deep cool blue
  [0.25, [14, 165, 233]], // 25°C sky cyan
  [0.5, [16, 185, 129]],  // 27°C emerald
  [0.75, [245, 158, 11]], // 29°C amber
  [1.0, [190, 18, 60]],   // 31°C warm crimson
];

const CHL_STOPS: [number, [number, number, number]][] = [
  [0.0, [15, 23, 82]],    // 0.03 mg/m³ oligotrophic indigo
  [0.3, [2, 132, 199]],   // ~0.15 mg/m³ clear blue
  [0.55, [13, 148, 136]], // ~0.6 mg/m³ teal
  [0.8, [101, 163, 13]],  // ~2.5 mg/m³ productive green
  [1.0, [234, 179, 8]],   // >=10 mg/m³ dense bloom yellow
];

export function sstToColor(sstC: number, alpha = 210): RgbaColor {
  const t = (sstC - 23) / (31 - 23);
  const [r, g, b] = interpolateStops(t, SST_STOPS);
  return [r, g, b, alpha];
}

export function chlorophyllToColor(chl: number, alpha = 210): RgbaColor {
  const safe = Math.max(0.03, Math.min(10, chl));
  const t = (Math.log10(safe) - Math.log10(0.03)) / (Math.log10(10) - Math.log10(0.03));
  const [r, g, b] = interpolateStops(t, CHL_STOPS);
  return [r, g, b, alpha];
}

export interface RasterOverlaySpec {
  width: number;
  height: number;
  bounds: [[number, number], [number, number]];
  rgba: Uint8ClampedArray;
}

/**
 * Convert a SatelliteGrid into top-to-bottom RGBA pixel buffer ready for an HTML5 Canvas
 * and Leaflet ImageOverlay.
 */
export function buildSatelliteRasterBuffer(grid: SatelliteGrid, alpha = 210): RasterOverlaySpec {
  const height = grid.lats.length;
  const width = grid.lons.length;
  const rgba = new Uint8ClampedArray(width * height * 4);

  if (height === 0 || width === 0) {
    return {width: 0, height: 0, bounds: [[0, 0], [0, 0]], rgba};
  }

  for (let i = 0; i < height; i++) {
    // Flip vertically so northernmost latitude renders at row 0
    const canvasRow = height - 1 - i;
    for (let j = 0; j < width; j++) {
      const val = grid.values[i][j];
      const offset = (canvasRow * width + j) * 4;
      if (val === null || !Number.isFinite(val)) {
        rgba[offset + 3] = 0;
        continue;
      }
      const [r, g, b, a] =
        grid.variable === 'sst' ? sstToColor(val, alpha) : chlorophyllToColor(val, alpha);
      rgba[offset] = r;
      rgba[offset + 1] = g;
      rgba[offset + 2] = b;
      rgba[offset + 3] = a;
    }
  }

  const dLat = height > 1 ? Math.abs(grid.lats[1] - grid.lats[0]) / 2 : 0.025;
  const dLon = width > 1 ? Math.abs(grid.lons[1] - grid.lons[0]) / 2 : 0.025;

  const bounds: [[number, number], [number, number]] = [
    [grid.lats[0] - dLat, grid.lons[0] - dLon],
    [grid.lats[height - 1] + dLat, grid.lons[width - 1] + dLon],
  ];

  return {width, height, bounds, rgba};
}

export function rasterToDataUrl(grid: SatelliteGrid, alpha = 205): {url: string; bounds: [[number, number], [number, number]]} | null {
  if (typeof document === 'undefined') return null;
  const spec = buildSatelliteRasterBuffer(grid, alpha);
  if (spec.width === 0 || spec.height === 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imageData = ctx.createImageData(spec.width, spec.height);
  imageData.data.set(spec.rgba);
  ctx.putImageData(imageData, 0, 0);
  return {url: canvas.toDataURL('image/png'), bounds: spec.bounds};
}
