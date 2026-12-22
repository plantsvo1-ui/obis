import {STUDY_BOUNDS} from '../lib/regions';
import type {ObisOccurrence} from '../types/ocean';

interface ObisResultItem {
  id?: string;
  scientificName?: string;
  family?: string;
  eventDate?: string;
  depth?: number;
  decimalLatitude?: number;
  decimalLongitude?: number;
  basisOfRecord?: string;
}

interface ObisResponse {
  results?: ObisResultItem[];
}

/**
 * Fetch real marine fish occurrence records from OBIS v3 inside the study bounding box.
 */
export async function fetchObisOccurrences(): Promise<ObisOccurrence[]> {
  const {minLat, maxLat, minLon, maxLon} = STUDY_BOUNDS;
  const wkt = `POLYGON((${minLon} ${minLat},${maxLon} ${minLat},${maxLon} ${maxLat},${minLon} ${maxLat},${minLon} ${minLat}))`;
  // Taxon ID 10194 = Actinopterygii (ray-finned fishes)
  const url = `https://api.obis.org/v3/occurrence?geometry=${encodeURIComponent(wkt)}&taxonid=10194&size=120`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`OBIS trả về mã lỗi ${response.status}`);
  }
  const data = (await response.json()) as ObisResponse;
  const items = Array.isArray(data.results) ? data.results : [];

  const deduped: ObisOccurrence[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (
      typeof item.decimalLatitude !== 'number' ||
      typeof item.decimalLongitude !== 'number' ||
      !item.scientificName
    ) {
      continue;
    }
    const key = `${item.scientificName}|${item.decimalLatitude.toFixed(2)}|${item.decimalLongitude.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    deduped.push({
      id: item.id ?? key,
      scientificName: item.scientificName,
      family: item.family,
      eventDate: item.eventDate,
      depth: typeof item.depth === 'number' ? item.depth : undefined,
      lat: item.decimalLatitude,
      lon: item.decimalLongitude,
      basisOfRecord: item.basisOfRecord,
    });
  }

  return deduped;
}
