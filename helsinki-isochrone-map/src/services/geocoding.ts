import type { GeocodingResult } from '../types';

// Helsinki metro area bounding box: minLon, maxLat, maxLon, minLat
const VIEWBOX = '24.5,60.45,25.4,60.05';

export async function searchAddress(query: string): Promise<GeocodingResult[]> {
  if (!query.trim() || query.length < 2) return [];

  const params = new URLSearchParams({
    q: query,
    format: 'json',
    viewbox: VIEWBOX,
    bounded: '1',
    limit: '6',
    addressdetails: '1',
    'accept-language': 'fi,en',
  });

  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { 'User-Agent': 'HelsinkiIsochroneMap/1.0 (open-source)' },
  });

  if (!res.ok) throw new Error(`Geocoding error: ${res.status}`);

  const items: NominatimItem[] = await res.json();
  return items.map(item => ({
    placeId: String(item.place_id),
    label: formatLabel(item),
    lat: parseFloat(item.lat),
    lon: parseFloat(item.lon),
  }));
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
  address: {
    road?: string;
    house_number?: string;
    suburb?: string;
    neighbourhood?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
  };
}

function formatLabel(item: NominatimItem): string {
  const a = item.address;
  const parts: string[] = [];

  if (a.road) {
    parts.push(a.road + (a.house_number ? ` ${a.house_number}` : ''));
  }
  const district = a.suburb ?? a.neighbourhood;
  if (district) parts.push(district);
  const city = a.city ?? a.town ?? a.village ?? a.municipality;
  if (city) parts.push(city);

  return parts.length > 0 ? parts.join(', ') : item.display_name.split(',').slice(0, 2).join(',').trim();
}
