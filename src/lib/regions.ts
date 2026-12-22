import type {GridBounds, PortLandmark, RangePair, SpeciesId, SpeciesProfile} from '../types/ocean';

/**
 * Offshore study region: Nam Trung Bo – Vung Tau
 * (Khanh Hoa – Ninh Thuan – Binh Thuan – La Gi – Binh Chau – Vung Tau)
 */
export const STUDY_BOUNDS: GridBounds = {
  minLat: 9.5,
  maxLat: 12.5,
  minLon: 106.75,
  maxLon: 110.0,
  step: 0.5,
};

export const MAP_CENTER: [number, number] = [10.95, 108.6];
export const MAP_INITIAL_ZOOM = 8;

export const COASTAL_PORTS: PortLandmark[] = [
  {name: 'Nha Trang', province: 'Khánh Hòa', lat: 12.2388, lon: 109.1967},
  {name: 'Cam Ranh', province: 'Khánh Hòa', lat: 11.9214, lon: 109.1591},
  {name: 'Phan Rang', province: 'Ninh Thuận', lat: 11.5646, lon: 109.0005},
  {name: 'Phan Thiết', province: 'Bình Thuận', lat: 10.9289, lon: 108.1021},
  {name: 'La Gi', province: 'Bình Thuận', lat: 10.6667, lon: 107.7667},
  {name: 'Bình Châu', province: 'Bà Rịa – Vũng Tàu', lat: 10.5586, lon: 107.5514},
  {name: 'Vũng Tàu', province: 'Bà Rịa – Vũng Tàu', lat: 10.346, lon: 107.0843},
];

export interface MapReferenceLabel {
  name: string;
  lat: number;
  lon: number;
  kind: 'country' | 'sea' | 'archipelago' | 'island';
  minZoom: number;
  maxZoom: number;
}

export const VIETNAMESE_REFERENCE_LABELS: MapReferenceLabel[] = [
  {name: 'Việt Nam', lat: 11.95, lon: 107.65, kind: 'country', minZoom: 4, maxZoom: 9},
  {name: 'Biển Đông', lat: 11.05, lon: 110.9, kind: 'sea', minZoom: 4, maxZoom: 10},
  {name: 'Quần đảo Hoàng Sa', lat: 16.5, lon: 112.0, kind: 'archipelago', minZoom: 4, maxZoom: 9},
  {name: 'Quần đảo Trường Sa', lat: 10.0, lon: 114.2, kind: 'archipelago', minZoom: 4, maxZoom: 9},
  {name: 'Côn Đảo', lat: 8.69, lon: 106.61, kind: 'island', minZoom: 7, maxZoom: 13},
];

export const SPECIES_PROFILES: Record<SpeciesId, SpeciesProfile> = {
  all: {
    id: 'all',
    name: 'Tổng hợp đa loài',
    scientificGroup: 'Cá nổi & cá đáy vùng thềm lục địa',
    sstRange: {min: 25.5, max: 29.0},
    chlorophyllRange: {min: 0.25, max: 2.0},
    currentRange: {min: 0.15, max: 0.85},
    description: 'Cân bằng cho cả cá nổi đại dương và cá nổi nhỏ ven bờ Nam Trung Bộ.',
  },
  tuna: {
    id: 'tuna',
    name: 'Cá ngừ đại dương / Vây vàng',
    scientificGroup: 'Thunnus spp.',
    sstRange: {min: 26.0, max: 28.5},
    chlorophyllRange: {min: 0.12, max: 0.65},
    currentRange: {min: 0.25, max: 0.95},
    description: 'Ưu tiên vùng nước trong, ranh giới mặt trận nhiệt rõ rệt ngoài khơi sâu.',
  },
  mackerel: {
    id: 'mackerel',
    name: 'Cá thu / Cá ngừ chù',
    scientificGroup: 'Scomberomorus / Auxis spp.',
    sstRange: {min: 25.5, max: 28.5},
    chlorophyllRange: {min: 0.25, max: 1.5},
    currentRange: {min: 0.2, max: 0.8},
    description: 'Tập trung dọc dải nước pha trộn giữa vùng nước trồi và nước khơi.',
  },
  scad: {
    id: 'scad',
    name: 'Cá nục / Cá trích',
    scientificGroup: 'Decapterus / Sardinella spp.',
    sstRange: {min: 24.5, max: 28.0},
    chlorophyllRange: {min: 0.5, max: 3.5},
    currentRange: {min: 0.15, max: 0.7},
    description: 'Thường tập trung ở vùng giàu sinh khối thực vật phù du gần vùng nước trồi Ninh Thuận – Bình Thuận.',
  },
  anchovy: {
    id: 'anchovy',
    name: 'Cá cơm',
    scientificGroup: 'Stolephorus / Encrasicholina spp.',
    sstRange: {min: 24.0, max: 27.5},
    chlorophyllRange: {min: 0.8, max: 5.0},
    currentRange: {min: 0.1, max: 0.55},
    description: 'Ưa vùng ven bờ giàu chlorophyll-a, sóng êm và dòng chảy vừa phải.',
  },
};

export const SPECIES_LIST: SpeciesProfile[] = Object.values(SPECIES_PROFILES);

/**
 * Preferred chlorophyll-a range (mg/m³) per species group.
 * Starting empirical values — not yet calibrated against catch records.
 */
export function getChlorophyllRange(species: SpeciesId): RangePair {
  return (SPECIES_PROFILES[species] ?? SPECIES_PROFILES.all).chlorophyllRange;
}

export function buildGridCoordinates(bounds: GridBounds = STUDY_BOUNDS): {lat: number; lon: number}[] {
  const points: {lat: number; lon: number}[] = [];
  for (let lat = bounds.minLat; lat <= bounds.maxLat + 1e-9; lat += bounds.step) {
    for (let lon = bounds.minLon; lon <= bounds.maxLon + 1e-9; lon += bounds.step) {
      points.push({
        lat: Number(lat.toFixed(4)),
        lon: Number(lon.toFixed(4)),
      });
    }
  }
  return points;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
