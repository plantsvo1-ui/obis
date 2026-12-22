export type SpeciesId = 'all' | 'tuna' | 'mackerel' | 'scad' | 'anchovy';

export interface RangePair {
  min: number;
  max: number;
}

export interface SpeciesProfile {
  id: SpeciesId;
  name: string;
  scientificGroup: string;
  sstRange: RangePair;
  chlorophyllRange: RangePair;
  currentRange: RangePair;
  description: string;
}

export interface GridBounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  step: number;
}

export interface PortLandmark {
  name: string;
  province: string;
  lat: number;
  lon: number;
}

export interface MarineCellRaw {
  lat: number;
  lon: number;
  sst: number | null;
  waveHeight: number | null;
  currentVelocity: number | null;
  currentDirection: number | null;
}

export interface MarineForecastFrame {
  time: string;
  cells: MarineCellRaw[];
}

export interface MarineDataset {
  times: string[];
  frames: MarineForecastFrame[];
  fetchedAt: string;
  source: string;
}

export interface SatelliteGrid {
  variable: 'sst' | 'chlorophyll';
  datasetId: string;
  timestamp: string;
  lats: number[];
  lons: number[];
  values: (number | null)[][];
  unit: string;
  minVal: number;
  maxVal: number;
}

export interface SatelliteBundle {
  sst: SatelliteGrid | null;
  chlorophyll: SatelliteGrid | null;
  fetchedAt: string;
  status: 'idle' | 'loading' | 'ready' | 'partial' | 'unconfigured' | 'error';
  errorMessage: string | null;
  isCorsBlocked: boolean;
}

export type ColorScaleMode = 'absolute' | 'relative';

export interface WeightDistribution {
  sst: number;
  front: number;
  chlorophyll: number;
  current: number;
  safety: number;
}

export interface PfzScoreBreakdown {
  sst: number | null;
  front: number | null;
  chlorophyll: number | null;
  current: number | null;
  safety: number | null;
}

export type HazardLevel = 'safe' | 'caution' | 'danger';

export interface ThermalFrontEdge {
  id: string;
  warmCellId: string;
  coldCellId: string;
  warmSst: number;
  coldSst: number;
  deltaSst: number;
  gradientCPer100Km: number;
  orientation: 'horizontal' | 'vertical';
  start: [number, number];
  end: [number, number];
  midpoint: [number, number];
}

export interface PfzCell {
  id: string;
  lat: number;
  lon: number;
  halfStep: number;
  sst: number | null;
  sstSource: 'satellite' | 'model';
  frontGradient: number;
  frontSource: 'satellite' | 'model';
  isThermalFront: boolean;
  chlorophyll: number | null;
  currentVelocity: number | null;
  currentDirection: number | null;
  waveHeight: number | null;
  hazardLevel: HazardLevel;
  hazardReasons: string[];
  totalScore: number;
  usedSatelliteWeights: boolean;
  weights: WeightDistribution;
  breakdown: PfzScoreBreakdown;
}

export interface ObisOccurrence {
  id: string;
  scientificName: string;
  family?: string;
  eventDate?: string;
  depth?: number;
  lat: number;
  lon: number;
  basisOfRecord?: string;
}

export interface LogbookEntry {
  id: string;
  date: string;
  lat: number;
  lon: number;
  species: string;
  catchKg: number | null;
  notes?: string;
}

export interface LogbookComparisonRow extends LogbookEntry {
  modelScore: number | null;
  sst: number | null;
  frontGradient: number | null;
  waveHeight: number | null;
  currentVelocity: number | null;
  distanceKm: number | null;
}

export interface LayerVisibility {
  pfzGrid: boolean;
  thermalFronts: boolean;
  hazardWarnings: boolean;
  satelliteChl: boolean;
  satelliteSst: boolean;
  currents: boolean;
  obis: boolean;
  logbook: boolean;
}

export type ActiveView = 'map' | 'logbook' | 'sources';
