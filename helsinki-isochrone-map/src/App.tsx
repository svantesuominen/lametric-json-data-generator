import { useState, useRef, useCallback, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import MapView from './components/MapView';
import { fetchIsochrones } from './services/isochrone';
import type { Address, TransportMode, IsochroneEntry } from './types';

let uid = 0;

export default function App() {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [mode, setMode] = useState<TransportMode>('transit');
  const [isochroneData, setIsochroneData] = useState<Record<string, IsochroneEntry>>({});

  const modeRef = useRef<TransportMode>(mode);
  const fetchingRef = useRef(new Set<string>());
  const epochRef = useRef(0);

  const doFetch = useCallback((addr: Address, m: TransportMode) => {
    const key = `${addr.id}:${m}`;
    if (fetchingRef.current.has(key)) return;
    fetchingRef.current.add(key);
    const epoch = epochRef.current;

    setIsochroneData(prev => ({
      ...prev,
      [addr.id]: { mode: m, loading: true, error: null, featureCollection: null },
    }));

    fetchIsochrones(addr.lat, addr.lon, m)
      .then(fc => {
        if (epochRef.current !== epoch) return;
        fetchingRef.current.delete(key);
        setIsochroneData(prev => ({
          ...prev,
          [addr.id]: { mode: m, loading: false, error: null, featureCollection: fc },
        }));
      })
      .catch((err: unknown) => {
        if (epochRef.current !== epoch) return;
        fetchingRef.current.delete(key);
        setIsochroneData(prev => ({
          ...prev,
          [addr.id]: {
            mode: m,
            loading: false,
            error: err instanceof Error ? err.message : String(err),
            featureCollection: null,
          },
        }));
      });
  }, []);

  // Fetch when addresses or mode changes
  useEffect(() => {
    addresses.forEach(addr => {
      const entry = isochroneData[addr.id];
      const alreadyHandled =
        entry?.mode === mode && (entry.loading || !!entry.featureCollection || !!entry.error);
      if (!alreadyHandled) doFetch(addr, mode);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addresses, mode]);

  const handleModeChange = useCallback((newMode: TransportMode) => {
    epochRef.current++;
    modeRef.current = newMode;
    fetchingRef.current.clear();
    setIsochroneData({});
    setMode(newMode);
  }, []);

  const addAddress = useCallback(
    (label: string, lat: number, lon: number) => {
      const id = `a${++uid}`;
      const addr: Address = { id, label, lat, lon };
      setAddresses(prev => [...prev, addr]);
      doFetch(addr, modeRef.current);
    },
    [doFetch],
  );

  const removeAddress = useCallback((id: string) => {
    setAddresses(prev => prev.filter(a => a.id !== id));
    setIsochroneData(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  return (
    <div className="app">
      <Sidebar
        addresses={addresses}
        mode={mode}
        isochroneData={isochroneData}
        onAddAddress={addAddress}
        onRemoveAddress={removeAddress}
        onModeChange={handleModeChange}
      />
      <MapView addresses={addresses} isochroneData={isochroneData} />
    </div>
  );
}
