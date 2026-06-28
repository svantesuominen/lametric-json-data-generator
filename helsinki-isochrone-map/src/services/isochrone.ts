import type { TransportMode } from '../types';

export const TIME_BANDS = [15, 30, 45, 60] as const;
export type TimeBand = (typeof TIME_BANDS)[number];

// Public Valhalla instance — no API key required
const VALHALLA_URL = 'https://valhalla1.openstreetmap.de/isochrone';

// Digitransit OTP isochrone endpoint
const DIGITRANSIT_URL = 'https://api.digitransit.fi/routing/v1/routers/hsl/isochrone';

const VALHALLA_COSTING: Record<Exclude<TransportMode, 'transit'>, string> = {
  walking: 'pedestrian',
  cycling: 'bicycle',
  car: 'auto',
};

export async function fetchIsochrones(
  lat: number,
  lon: number,
  mode: TransportMode
): Promise<GeoJSON.FeatureCollection> {
  if (mode === 'transit') return fetchTransitIsochrones(lat, lon);
  return fetchValhallaIsochrones(lat, lon, mode);
}

async function fetchValhallaIsochrones(
  lat: number,
  lon: number,
  mode: Exclude<TransportMode, 'transit'>
): Promise<GeoJSON.FeatureCollection> {
  const body = {
    locations: [{ lon, lat }],
    costing: VALHALLA_COSTING[mode],
    contours: TIME_BANDS.map(time => ({ time })),
    polygons: true,
    denoise: 0.5,
    generalize: 150,
  };

  const res = await fetch(VALHALLA_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) throw new Error(`Routing service error ${res.status}. Try again shortly.`);

  const fc: GeoJSON.FeatureCollection = await res.json();

  // Ensure contour property is present on every feature
  fc.features = fc.features.map(f => ({
    ...f,
    properties: { ...f.properties, contour: f.properties?.contour ?? 0 },
  }));

  return fc;
}

async function fetchTransitIsochrones(lat: number, lon: number): Promise<GeoJSON.FeatureCollection> {
  const apiKey = import.meta.env.VITE_DIGITRANSIT_KEY as string | undefined;
  const headers: Record<string, string> = {};
  if (apiKey) headers['digitransit-subscription-key'] = apiKey;

  // Use a representative weekday morning for transit
  const date = getNextWeekday();
  const params = new URLSearchParams({
    fromPlace: `${lat},${lon}`,
    mode: 'WALK,TRANSIT',
    date,
    time: '08:30:00',
    cutoffSec: TIME_BANDS.map(m => m * 60).join(','),
    maxWalkDistance: '1200',
    walkSpeed: '1.33',
  });

  const res = await fetch(`${DIGITRANSIT_URL}?${params}`, { headers });

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      'Digitransit API key required for transit. Add VITE_DIGITRANSIT_KEY to your .env (free at portal.digitransit.fi).'
    );
  }
  if (!res.ok) throw new Error(`Digitransit error ${res.status}.`);

  const data = await res.json();

  // Normalize: Digitransit returns time in seconds, convert to minutes as "contour"
  if (data.type === 'FeatureCollection') {
    data.features = (data.features as GeoJSON.Feature[]).map(f => ({
      ...f,
      properties: {
        ...f.properties,
        contour: Math.round(((f.properties?.time as number | undefined) ?? 0) / 60),
      },
    }));
    return data as GeoJSON.FeatureCollection;
  }

  return { type: 'FeatureCollection', features: [] };
}

function getNextWeekday(): string {
  const d = new Date();
  // Skip to Monday if weekend
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  if (d.getDay() === 6) d.setDate(d.getDate() + 2);
  return d.toISOString().split('T')[0];
}
