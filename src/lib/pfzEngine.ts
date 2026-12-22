import {getChlorophyllRange, haversineKm, SPECIES_PROFILES, STUDY_BOUNDS} from './regions';
import {computeCellFrontP90, geometricMean, percentile, sampleCellValues} from './satelliteGrid';
import type {
  ColorScaleMode,
  HazardLevel,
  MarineCellRaw,
  PfzCell,
  PfzScoreBreakdown,
  RangePair,
  SatelliteGrid,
  SpeciesId,
  ThermalFrontEdge,
  WeightDistribution,
} from '../types/ocean';

export {getChlorophyllRange};

/**
 * Base ecological weights totaling exactly 1.00.
 * When any optional variable (e.g. Chlorophyll-a) or dynamic field is missing,
 * remaining weights are redistributed proportionally so they always sum to 1.00.
 */
export const BASE_WEIGHTS: WeightDistribution = {
  sst: 0.25,
  front: 0.25,
  chlorophyll: 0.25,
  current: 0.15,
  safety: 0.1,
};

/**
 * Thermal front highlight threshold (°C per 100 km), aligned 1:1 with scoreThermalFront >= 60.
 * 100 * (1 - exp(-1.42 / 1.55)) = 60.
 */
export const THERMAL_FRONT_GRADIENT_THRESHOLD = 1.42;

/**
 * Honest 2-tier sea-state hazard thresholds strictly from Open-Meteo Marine variables
 * (wave_height in m and ocean_current_velocity in m/s). Wind is not fetched by /v1/marine.
 * Aligned with scoreWaveSafety: 2.0 m -> 44 (caution), 3.0 m -> 19 (danger).
 */
export const HAZARD_THRESHOLDS = {
  waveDangerM: 3.0,
  waveCautionM: 2.0,
  currentDangerMs: 1.5,
  currentCautionMs: 1.0,
} as const;

export function classifySeaHazard(
  waveHeightM: number | null,
  currentVelocityMs: number | null,
): {level: HazardLevel; reasons: string[]} {
  const dangerReasons: string[] = [];
  const cautionReasons: string[] = [];

  if (waveHeightM !== null && Number.isFinite(waveHeightM)) {
    if (waveHeightM >= HAZARD_THRESHOLDS.waveDangerM) {
      dangerReasons.push(`Sóng cao ${waveHeightM.toFixed(1).replace('.', ',')} m`);
    } else if (waveHeightM >= HAZARD_THRESHOLDS.waveCautionM) {
      cautionReasons.push(`Sóng ${waveHeightM.toFixed(1).replace('.', ',')} m`);
    }
  }

  if (currentVelocityMs !== null && Number.isFinite(currentVelocityMs)) {
    if (currentVelocityMs >= HAZARD_THRESHOLDS.currentDangerMs) {
      dangerReasons.push(`Dòng chảy rất mạnh ${currentVelocityMs.toFixed(2).replace('.', ',')} m/s`);
    } else if (currentVelocityMs >= HAZARD_THRESHOLDS.currentCautionMs) {
      cautionReasons.push(`Dòng chảy mạnh ${currentVelocityMs.toFixed(2).replace('.', ',')} m/s`);
    }
  }

  if (dangerReasons.length > 0) {
    return {level: 'danger', reasons: [...dangerReasons, ...cautionReasons]};
  }
  if (cautionReasons.length > 0) {
    return {level: 'caution', reasons: cautionReasons};
  }
  return {level: 'safe', reasons: []};
}

/**
 * Detect adjacent horizontal/vertical warm–cold ocean cell pairs whose distance-normalized
 * SST gradient meets or exceeds the thermal front threshold (default 1.42 °C / 100 km).
 * Missing/land neighbor cells are cleanly ignored.
 */
export function detectThermalFrontEdges(
  cells: PfzCell[],
  step: number = STUDY_BOUNDS.step,
  minGradientCPer100Km: number = THERMAL_FRONT_GRADIENT_THRESHOLD,
): ThermalFrontEdge[] {
  const byId = new Map<string, PfzCell>();
  for (const c of cells) {
    byId.set(c.id, c);
  }

  const edges: ThermalFrontEdge[] = [];
  const half = (step / 2) * 0.96;

  for (const c of cells) {
    if (c.sst === null || !Number.isFinite(c.sst)) continue;

    // Check north (+lat) and east (+lon) neighbors once each so every shared border is unique
    const neighbors: {dLat: number; dLon: number; orientation: 'horizontal' | 'vertical'}[] = [
      {dLat: step, dLon: 0, orientation: 'horizontal'},
      {dLat: 0, dLon: step, orientation: 'vertical'},
    ];

    for (const nb of neighbors) {
      const nId = `${(c.lat + nb.dLat).toFixed(4)}|${(c.lon + nb.dLon).toFixed(4)}`;
      const neighbor = byId.get(nId);
      if (!neighbor || neighbor.sst === null || !Number.isFinite(neighbor.sst)) continue;

      const deltaSst = Math.abs(c.sst - neighbor.sst);
      const distKm = haversineKm(c.lat, c.lon, neighbor.lat, neighbor.lon);
      if (distKm <= 0) continue;

      const gradientCPer100Km = (deltaSst / distKm) * 100;
      if (gradientCPer100Km < minGradientCPer100Km) continue;

      const warmCell = c.sst >= neighbor.sst ? c : neighbor;
      const coldCell = c.sst >= neighbor.sst ? neighbor : c;

      const start: [number, number] =
        nb.orientation === 'horizontal'
          ? [c.lat + step / 2, c.lon - half]
          : [c.lat - half, c.lon + step / 2];
      const end: [number, number] =
        nb.orientation === 'horizontal'
          ? [c.lat + step / 2, c.lon + half]
          : [c.lat + half, c.lon + step / 2];
      const midpoint: [number, number] = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];

      edges.push({
        id: `${c.id}__${neighbor.id}`,
        warmCellId: warmCell.id,
        coldCellId: coldCell.id,
        warmSst: Number(warmCell.sst!.toFixed(2)),
        coldSst: Number(coldCell.sst!.toFixed(2)),
        deltaSst: Number(deltaSst.toFixed(2)),
        gradientCPer100Km: Number(gradientCPer100Km.toFixed(2)),
        orientation: nb.orientation,
        start,
        end,
        midpoint,
      });
    }
  }

  return edges.sort((a, b) => b.gradientCPer100Km - a.gradientCPer100Km);
}

/**
 * Smooth Gaussian bell-curve score centered at the ecological optimum (no flat 100% plateau).
 * Returns null if the dynamic input is missing so its weight can be redistributed.
 */
export function scoreBellCurve(
  value: number | null,
  range: RangePair,
  sigmaScale = 2.2,
): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const center = (range.min + range.max) / 2;
  const halfSpan = Math.max(1e-6, (range.max - range.min) / 2);
  const sigma = halfSpan / (sigmaScale / 2);
  const z = (value - center) / sigma;
  return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-0.5 * z * z))));
}

/**
 * Kept for backwards compatibility with any callers referencing scoreRange.
 */
export function scoreRange(value: number | null, range: RangePair, falloff?: number): number {
  if (value === null || !Number.isFinite(value)) return 0;
  const center = (range.min + range.max) / 2;
  const sigma = falloff && falloff > 0 ? falloff * 0.65 : Math.max(1e-6, (range.max - range.min) / 2.2);
  const z = (value - center) / sigma;
  return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-0.5 * z * z))));
}

/**
 * Smooth log10 Gaussian bell curve for chlorophyll-a (mg/m³).
 */
export function scoreChlorophyllLog(chl: number | null, range: RangePair): number | null {
  if (chl === null || !Number.isFinite(chl) || chl <= 0) return null;
  const logVal = Math.log10(chl);
  const logMin = Math.log10(Math.max(0.01, range.min));
  const logMax = Math.log10(Math.max(range.min + 0.01, range.max));
  const center = (logMin + logMax) / 2;
  const sigma = Math.max(0.18, (logMax - logMin) / 2.2);
  const z = (logVal - center) / sigma;
  return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-0.5 * z * z))));
}

/**
 * Smooth exponential saturation curve for thermal front magnitude (°C per 100 km).
 * Avoids early clamping at 100 so moderate vs sharp fronts remain distinguishable.
 */
export function scoreThermalFront(gradientCPer100Km: number | null): number | null {
  if (gradientCPer100Km === null || !Number.isFinite(gradientCPer100Km)) return null;
  if (gradientCPer100Km <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(100 * (1 - Math.exp(-gradientCPer100Km / 1.55)))));
}

/**
 * Continuous sea-state safety score based on significant wave height (m).
 * Returns null if missing (never substitutes an inflated constant).
 */
export function scoreWaveSafety(waveHeightM: number | null): number | null {
  if (waveHeightM === null || !Number.isFinite(waveHeightM)) return null;
  if (waveHeightM <= 0.4) return 100;
  // Smooth decay from calm seas (~0.5m: 96) through moderate (~1.5m: 70, ~2.0m: 50) to rough (~3.5m+: <15)
  const excess = Math.max(0, waveHeightM - 0.4);
  return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-Math.pow(excess / 1.85, 1.45)))));
}

/**
 * Compute model-grid SST gradient (°C per 100 km) via central/one-sided differences.
 */
export function computeModelFrontMap(cells: MarineCellRaw[]): Map<string, number> {
  const byCoord = new Map<string, MarineCellRaw>();
  for (const c of cells) {
    byCoord.set(`${c.lat.toFixed(4)}|${c.lon.toFixed(4)}`, c);
  }

  const step = STUDY_BOUNDS.step;
  const out = new Map<string, number>();

  for (const c of cells) {
    if (c.sst === null) {
      continue;
    }
    const north = byCoord.get(`${(c.lat + step).toFixed(4)}|${c.lon.toFixed(4)}`);
    const south = byCoord.get(`${(c.lat - step).toFixed(4)}|${c.lon.toFixed(4)}`);
    const east = byCoord.get(`${c.lat.toFixed(4)}|${(c.lon + step).toFixed(4)}`);
    const west = byCoord.get(`${c.lat.toFixed(4)}|${(c.lon - step).toFixed(4)}`);

    let gy = 0;
    if (north?.sst != null && south?.sst != null) {
      gy = (north.sst - south.sst) / (2 * step * 111.32);
    } else if (north?.sst != null) {
      gy = (north.sst - c.sst) / (step * 111.32);
    } else if (south?.sst != null) {
      gy = (c.sst - south.sst) / (step * 111.32);
    }

    const lonKmFactor = 111.32 * Math.cos((c.lat * Math.PI) / 180);
    let gx = 0;
    if (east?.sst != null && west?.sst != null) {
      gx = (east.sst - west.sst) / (2 * step * lonKmFactor);
    } else if (east?.sst != null) {
      gx = (east.sst - c.sst) / (step * lonKmFactor);
    } else if (west?.sst != null) {
      gx = (c.sst - west.sst) / (step * lonKmFactor);
    }

    out.set(`${c.lat.toFixed(4)}|${c.lon.toFixed(4)}`, Math.hypot(gx, gy) * 100);
  }

  return out;
}

export interface ScoreOptions {
  species: SpeciesId;
  useSatellite: boolean;
  satSst?: SatelliteGrid | null;
  satChl?: SatelliteGrid | null;
  step?: number;
}

/**
 * Compute proportional effective weights across all non-null dynamic sub-scores
 * so active weights strictly sum to 1.00 (no fake missing-variable constants).
 */
export function resolveEffectiveWeights(
  breakdown: PfzScoreBreakdown,
  includeChlorophyll: boolean,
): WeightDistribution {
  const raw: WeightDistribution = {
    sst: breakdown.sst !== null ? BASE_WEIGHTS.sst : 0,
    front: breakdown.front !== null ? BASE_WEIGHTS.front : 0,
    chlorophyll: includeChlorophyll && breakdown.chlorophyll !== null ? BASE_WEIGHTS.chlorophyll : 0,
    current: breakdown.current !== null ? BASE_WEIGHTS.current : 0,
    safety: breakdown.safety !== null ? BASE_WEIGHTS.safety : 0,
  };

  const sum = raw.sst + raw.front + raw.chlorophyll + raw.current + raw.safety;
  if (sum <= 0) {
    return {sst: 0, front: 0, chlorophyll: 0, current: 0, safety: 0};
  }

  return {
    sst: raw.sst / sum,
    front: raw.front / sum,
    chlorophyll: raw.chlorophyll / sum,
    current: raw.current / sum,
    safety: raw.safety / sum,
  };
}

/**
 * Compute honest weighted 0–100 PFZ score with NO min-max rescaling or additive bonuses.
 */
export function computeWeightedTotal(
  breakdown: PfzScoreBreakdown,
  useSatelliteWeights: boolean,
): number {
  const w = resolveEffectiveWeights(breakdown, useSatelliteWeights);
  const score =
    (breakdown.sst ?? 0) * w.sst +
    (breakdown.front ?? 0) * w.front +
    (breakdown.chlorophyll ?? 0) * w.chlorophyll +
    (breakdown.current ?? 0) * w.current +
    (breakdown.safety ?? 0) * w.safety;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function scorePfzGrid(cells: MarineCellRaw[], options: ScoreOptions): PfzCell[] {
  const profile = SPECIES_PROFILES[options.species] ?? SPECIES_PROFILES.all;
  const chlRange = getChlorophyllRange(options.species);
  const step = options.step ?? STUDY_BOUNDS.step;
  const halfStep = step / 2;
  const modelFronts = computeModelFrontMap(cells);

  const scored: PfzCell[] = [];

  for (const c of cells) {
    // Open-Meteo returns null SST/wave/current over land cells — use as sea mask
    if (c.sst === null && c.waveHeight === null && c.currentVelocity === null) {
      continue;
    }

    const key = `${c.lat.toFixed(4)}|${c.lon.toFixed(4)}`;
    let sst = c.sst;
    let sstSource: 'satellite' | 'model' = 'model';
    let frontGradient: number | null = modelFronts.has(key) ? modelFronts.get(key)! : null;
    let frontSource: 'satellite' | 'model' = 'model';
    let chlorophyll: number | null = null;

    if (options.useSatellite && options.satSst) {
      const satSamples = sampleCellValues(options.satSst, c.lat, c.lon, halfStep);
      if (satSamples.length > 0) {
        sst = satSamples.reduce((sum, v) => sum + v, 0) / satSamples.length;
        sstSource = 'satellite';
      }
      const p90 = computeCellFrontP90(options.satSst, c.lat, c.lon, halfStep);
      if (p90 !== null) {
        frontGradient = p90;
        frontSource = 'satellite';
      }
    }

    if (options.useSatellite && options.satChl) {
      const chlSamples = sampleCellValues(options.satChl, c.lat, c.lon, halfStep);
      chlorophyll = geometricMean(chlSamples);
    }

    const breakdown: PfzScoreBreakdown = {
      sst: scoreBellCurve(sst, profile.sstRange, 2.2),
      front: scoreThermalFront(frontGradient),
      chlorophyll: options.useSatellite ? scoreChlorophyllLog(chlorophyll, chlRange) : null,
      current: scoreBellCurve(c.currentVelocity, profile.currentRange, 2.2),
      safety: scoreWaveSafety(c.waveHeight),
    };

    const frontGradRounded = frontGradient !== null ? Number(frontGradient.toFixed(2)) : 0;
    const isThermalFront =
      frontGradient !== null && frontGradient >= THERMAL_FRONT_GRADIENT_THRESHOLD;
    const hazard = classifySeaHazard(c.waveHeight, c.currentVelocity);

    const usedSatelliteWeights = Boolean(options.useSatellite && breakdown.chlorophyll !== null);
    const weights = resolveEffectiveWeights(breakdown, usedSatelliteWeights);
    const totalScore = computeWeightedTotal(breakdown, usedSatelliteWeights);

    scored.push({
      id: key,
      lat: c.lat,
      lon: c.lon,
      halfStep,
      sst: sst !== null ? Number(sst.toFixed(2)) : null,
      sstSource,
      frontGradient: frontGradRounded,
      frontSource,
      isThermalFront,
      chlorophyll: chlorophyll !== null ? Number(chlorophyll.toFixed(3)) : null,
      currentVelocity: c.currentVelocity !== null ? Number(c.currentVelocity.toFixed(2)) : null,
      currentDirection: c.currentDirection !== null ? Math.round(c.currentDirection) : null,
      waveHeight: c.waveHeight !== null ? Number(c.waveHeight.toFixed(2)) : null,
      hazardLevel: hazard.level,
      hazardReasons: hazard.reasons,
      totalScore,
      usedSatelliteWeights,
      weights,
      breakdown,
    });
  }

  return scored.sort((a, b) => b.totalScore - a.totalScore);
}

/**
 * 5-stop high-contrast oceanographic palette with perceptually distinct breakpoints.
 */
export interface ColorStopSpec {
  color: string;
  label: string;
  opacity: number;
  overlayOpacity: number;
  min: number;
  max: number;
}

export const PFZ_COLORS = {
  veryLow: '#6baed6',  // 0–39: pale cool blue-slate
  lowMed: '#2ec4b6',   // 40–59: teal-green
  moderate: '#f9c74f', // 60–74: warm yellow
  high: '#f8961e',     // 75–84: bright orange
  veryHigh: '#d62828', // 85–100: deep coral-red
} as const;

export function getScoreLabel(score: number): string {
  if (score >= 85) return 'Rất cao';
  if (score >= 75) return 'Cao';
  if (score >= 60) return 'Khá';
  if (score >= 40) return 'Trung bình';
  return 'Thấp';
}

export function getScoreColor(score: number): string {
  if (score >= 85) return PFZ_COLORS.veryHigh;
  if (score >= 75) return PFZ_COLORS.high;
  if (score >= 60) return PFZ_COLORS.moderate;
  if (score >= 40) return PFZ_COLORS.lowMed;
  return PFZ_COLORS.veryLow;
}

export function getScoreOpacity(score: number, hasRasterOverlay = false): number {
  if (score >= 85) return hasRasterOverlay ? 0.44 : 0.58;
  if (score >= 75) return hasRasterOverlay ? 0.42 : 0.55;
  if (score >= 60) return hasRasterOverlay ? 0.4 : 0.52;
  if (score >= 40) return hasRasterOverlay ? 0.36 : 0.48;
  return hasRasterOverlay ? 0.18 : 0.25;
}

export interface ColorScaleLegend {
  mode: ColorScaleMode;
  stops: ColorStopSpec[];
  minScore: number;
  maxScore: number;
}

export function buildColorScaleLegend(
  scores: number[],
  mode: ColorScaleMode,
): ColorScaleLegend {
  const valid = scores.filter((s) => Number.isFinite(s));
  const minScore = valid.length > 0 ? Math.min(...valid) : 0;
  const maxScore = valid.length > 0 ? Math.max(...valid) : 100;

  if (mode === 'relative' && valid.length >= 2 && maxScore > minScore) {
    const p20 = Math.round(percentile(valid, 20));
    const p40 = Math.round(percentile(valid, 40));
    const p65 = Math.round(percentile(valid, 65));
    const p85 = Math.round(percentile(valid, 85));

    return {
      mode,
      minScore,
      maxScore,
      stops: [
        {color: PFZ_COLORS.veryLow, label: 'Thấp nhất đợt', opacity: 0.25, overlayOpacity: 0.18, min: minScore, max: p20},
        {color: PFZ_COLORS.lowMed, label: 'Dưới TB đợt', opacity: 0.48, overlayOpacity: 0.36, min: p20, max: p40},
        {color: PFZ_COLORS.moderate, label: 'Trung bình đợt', opacity: 0.52, overlayOpacity: 0.4, min: p40, max: p65},
        {color: PFZ_COLORS.high, label: 'Cao trong đợt', opacity: 0.55, overlayOpacity: 0.42, min: p65, max: p85},
        {color: PFZ_COLORS.veryHigh, label: 'Đỉnh đợt', opacity: 0.58, overlayOpacity: 0.44, min: p85, max: maxScore},
      ],
    };
  }

  return {
    mode: 'absolute',
    minScore,
    maxScore,
    stops: [
      {color: PFZ_COLORS.veryLow, label: 'Thấp', opacity: 0.25, overlayOpacity: 0.18, min: 0, max: 39},
      {color: PFZ_COLORS.lowMed, label: 'Trung bình', opacity: 0.48, overlayOpacity: 0.36, min: 40, max: 59},
      {color: PFZ_COLORS.moderate, label: 'Khá', opacity: 0.52, overlayOpacity: 0.4, min: 60, max: 74},
      {color: PFZ_COLORS.high, label: 'Cao', opacity: 0.55, overlayOpacity: 0.42, min: 75, max: 84},
      {color: PFZ_COLORS.veryHigh, label: 'Rất cao', opacity: 0.58, overlayOpacity: 0.44, min: 85, max: 100},
    ],
  };
}

export function getDisplayStyleForCell(
  score: number,
  legend: ColorScaleLegend,
  hasRasterOverlay = false,
): {color: string; fillOpacity: number} {
  if (legend.mode === 'relative' && legend.stops.length === 5 && legend.maxScore > legend.minScore) {
    const [s0, s1, s2, s3, s4] = legend.stops;
    let chosen = s0;
    if (score >= s4.min) chosen = s4;
    else if (score >= s3.min) chosen = s3;
    else if (score >= s2.min) chosen = s2;
    else if (score >= s1.min) chosen = s1;
    return {
      color: chosen.color,
      fillOpacity: hasRasterOverlay ? chosen.overlayOpacity : chosen.opacity,
    };
  }

  return {
    color: getScoreColor(score),
    fillOpacity: getScoreOpacity(score, hasRasterOverlay),
  };
}
