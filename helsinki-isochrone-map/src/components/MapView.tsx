import { useEffect, useRef, useCallback } from 'react';
import maplibregl, { Map, Marker } from 'maplibre-gl';
import { computeIntersections } from '../services/intersection';
import type { Address, IsochroneEntry } from '../types';

const HELSINKI: [number, number] = [24.9384, 60.1699];

const ADDRESS_COLORS = ['#38bdf8', '#a78bfa', '#f472b6', '#fb923c', '#34d399', '#facc15'];

const BAND_COLORS: Record<number, string> = {
  15: '#22c55e',
  30: '#eab308',
  45: '#f97316',
  60: '#ef4444',
};
const BAND_OPACITY: Record<number, number> = {
  15: 0.5,
  30: 0.38,
  45: 0.26,
  60: 0.16,
};

interface Props {
  addresses: Address[];
  isochroneData: Record<string, IsochroneEntry>;
}

export default function MapView({ addresses, isochroneData }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Map | null>(null);
  const markersRef = useRef<Record<string, Marker>>({});
  const layersRef = useRef<string[]>([]);
  const sourcesRef = useRef<string[]>([]);

  // Initialize map once
  useEffect(() => {
    if (!containerRef.current) return;
    const m = new Map({
      container: containerRef.current,
      style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
      center: HELSINKI,
      zoom: 11,
      attributionControl: true,
    });
    mapRef.current = m;
    return () => {
      m.remove();
      mapRef.current = null;
    };
  }, []);

  const clearLayers = useCallback((m: Map) => {
    layersRef.current.forEach(id => { if (m.getLayer(id)) m.removeLayer(id); });
    sourcesRef.current.forEach(id => { if (m.getSource(id)) m.removeSource(id); });
    layersRef.current = [];
    sourcesRef.current = [];
  }, []);

  const addSource = useCallback((m: Map, id: string, data: GeoJSON.FeatureCollection) => {
    m.addSource(id, { type: 'geojson', data });
    sourcesRef.current.push(id);
  }, []);

  const addLayer = useCallback((m: Map, layer: maplibregl.LayerSpecification) => {
    m.addLayer(layer);
    layersRef.current.push(layer.id);
  }, []);

  const updateMap = useCallback(() => {
    const m = mapRef.current;
    if (!m) return;

    clearLayers(m);

    // Sync markers
    const activeIds = new Set(addresses.map(a => a.id));
    Object.entries(markersRef.current).forEach(([id, marker]) => {
      if (!activeIds.has(id)) {
        marker.remove();
        delete markersRef.current[id];
      }
    });

    addresses.forEach((addr, i) => {
      if (!markersRef.current[addr.id]) {
        const color = ADDRESS_COLORS[i % ADDRESS_COLORS.length];
        const el = createPinElement(i + 1, color);
        const popup = new maplibregl.Popup({ offset: 28 }).setText(addr.label);
        markersRef.current[addr.id] = new Marker({ element: el })
          .setLngLat([addr.lon, addr.lat])
          .setPopup(popup)
          .addTo(m);
      }
    });

    // Individual background isochrones (faint outline per address)
    addresses.forEach((addr, i) => {
      const entry = isochroneData[addr.id];
      if (!entry?.featureCollection) return;
      const color = ADDRESS_COLORS[i % ADDRESS_COLORS.length];
      const srcId = `bg-${addr.id}`;
      addSource(m, srcId, entry.featureCollection);
      addLayer(m, {
        id: `bg-fill-${addr.id}`,
        type: 'fill',
        source: srcId,
        paint: { 'fill-color': color, 'fill-opacity': 0.06 },
      });
      addLayer(m, {
        id: `bg-line-${addr.id}`,
        type: 'line',
        source: srcId,
        paint: { 'line-color': color, 'line-width': 1, 'line-opacity': 0.35 },
      });
    });

    // Intersection / single-address heatmap layers
    const loadedFCs = addresses
      .map(a => isochroneData[a.id]?.featureCollection)
      .filter((fc): fc is GeoJSON.FeatureCollection => fc != null);

    if (loadedFCs.length === 0) return;

    const intersections = computeIntersections(loadedFCs);

    // Add from largest time band downwards so shorter bands render on top
    ([60, 45, 30, 15] as const).forEach(band => {
      const feature = intersections.get(band);
      if (!feature) return;
      const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [feature] };
      const srcId = `int-${band}`;
      addSource(m, srcId, fc);
      addLayer(m, {
        id: `int-fill-${band}`,
        type: 'fill',
        source: srcId,
        paint: {
          'fill-color': BAND_COLORS[band],
          'fill-opacity': BAND_OPACITY[band],
        },
      });
    });

    // Bright outline for the innermost (15-min) intersection
    const inner = intersections.get(15);
    if (inner) {
      const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [inner] };
      const srcId = 'int-outline';
      addSource(m, srcId, fc);
      addLayer(m, {
        id: 'int-line-15',
        type: 'line',
        source: srcId,
        paint: { 'line-color': BAND_COLORS[15], 'line-width': 2.5, 'line-opacity': 0.85 },
      });
    }
  }, [addresses, isochroneData, clearLayers, addSource, addLayer]);

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;

    if (m.isStyleLoaded()) {
      updateMap();
    } else {
      m.once('load', updateMap);
      return () => { m.off('load', updateMap); };
    }
  }, [updateMap]);

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map-container" />
      <Legend />
    </div>
  );
}

function Legend() {
  return (
    <div className="legend">
      <div className="legend-title">Reachability</div>
      {([15, 30, 45, 60] as const).map(band => (
        <div key={band} className="legend-row">
          <span className="legend-swatch" style={{ background: BAND_COLORS[band] }} />
          <span>≤ {band} min</span>
        </div>
      ))}
      <div className="legend-note">
        Colored zone = area reachable from <em>all</em> addresses within the time limit
      </div>
    </div>
  );
}

function createPinElement(index: number, color: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'map-pin-wrap';

  const pin = document.createElement('div');
  pin.className = 'map-pin';
  pin.style.background = color;

  const label = document.createElement('span');
  label.textContent = String(index);
  pin.appendChild(label);

  const tip = document.createElement('div');
  tip.className = 'map-pin-tip';
  tip.style.borderTopColor = color;

  wrap.appendChild(pin);
  wrap.appendChild(tip);
  return wrap;
}
