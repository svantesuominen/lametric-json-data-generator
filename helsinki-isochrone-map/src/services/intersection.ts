import { intersect } from '@turf/turf';
import type { Feature, Polygon, MultiPolygon } from 'geojson';
import { TIME_BANDS, type TimeBand } from './isochrone';

type PolyFeature = Feature<Polygon | MultiPolygon>;

/**
 * Given multiple isochrone feature collections (one per address), compute
 * the intersection polygon for each time band.
 * Returns a map of time-band → intersection feature (null if no overlap).
 */
export function computeIntersections(
  featureCollections: GeoJSON.FeatureCollection[]
): Map<TimeBand, PolyFeature> {
  const result = new Map<TimeBand, PolyFeature>();

  for (const band of TIME_BANDS) {
    const features = featureCollections
      .map(fc => fc.features.find(f => f.properties?.contour === band))
      .filter((f): f is PolyFeature =>
        f != null &&
        (f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon')
      );

    if (features.length === 0) continue;
    if (features.length === 1) {
      result.set(band, features[0]);
      continue;
    }

    let acc: PolyFeature | null = features[0];
    for (let i = 1; i < features.length; i++) {
      if (!acc) break;
      try {
        // @turf/turf intersect returns Feature<Polygon|MultiPolygon>|null
        acc = intersect(acc as PolyFeature, features[i] as PolyFeature) as PolyFeature | null;
      } catch {
        acc = null;
      }
    }

    if (acc) result.set(band, acc);
  }

  return result;
}
