export type TransportMode = 'walking' | 'cycling' | 'car' | 'transit';

export interface Address {
  id: string;
  label: string;
  lat: number;
  lon: number;
}

export interface GeocodingResult {
  placeId: string;
  label: string;
  lat: number;
  lon: number;
}

export interface IsochroneEntry {
  mode: TransportMode;
  loading: boolean;
  error: string | null;
  featureCollection: GeoJSON.FeatureCollection | null;
}
