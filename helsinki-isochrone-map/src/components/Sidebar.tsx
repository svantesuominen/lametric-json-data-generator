import AddressSearch from './AddressSearch';
import type { Address, TransportMode, IsochroneEntry, GeocodingResult } from '../types';

const MODES: { key: TransportMode; label: string; icon: string }[] = [
  { key: 'transit', label: 'Transit', icon: '🚌' },
  { key: 'walking', label: 'Walk', icon: '🚶' },
  { key: 'cycling', label: 'Bike', icon: '🚲' },
  { key: 'car', label: 'Car', icon: '🚗' },
];

const ADDRESS_COLORS = ['#38bdf8', '#a78bfa', '#f472b6', '#fb923c', '#34d399', '#facc15'];
const MAX_ADDRESSES = 6;

interface Props {
  addresses: Address[];
  mode: TransportMode;
  isochroneData: Record<string, IsochroneEntry>;
  onAddAddress: (label: string, lat: number, lon: number) => void;
  onRemoveAddress: (id: string) => void;
  onModeChange: (mode: TransportMode) => void;
}

export default function Sidebar({
  addresses,
  mode,
  isochroneData,
  onAddAddress,
  onRemoveAddress,
  onModeChange,
}: Props) {
  function handleSelect(result: GeocodingResult) {
    if (addresses.length >= MAX_ADDRESSES) return;
    onAddAddress(result.label, result.lat, result.lon);
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h1 className="sidebar-title">
          <span>&#128205;</span> Helsinki Isochrone
        </h1>
        <p className="sidebar-subtitle">
          Find the optimal place to live based on travel time from your key addresses.
        </p>
      </div>

      <section className="sidebar-section">
        <label className="section-label">Transport mode</label>
        <div className="mode-buttons">
          {MODES.map(m => (
            <button
              key={m.key}
              className={`mode-btn ${mode === m.key ? 'active' : ''}`}
              onClick={() => onModeChange(m.key)}
            >
              <span className="mode-icon">{m.icon}</span>
              <span>{m.label}</span>
            </button>
          ))}
        </div>
        {mode === 'transit' && (
          <p className="mode-note">
            Requires a free{' '}
            <a href="https://portal.digitransit.fi/" target="_blank" rel="noopener noreferrer">
              Digitransit API key
            </a>{' '}
            in <code>.env</code> as <code>VITE_DIGITRANSIT_KEY</code>.
          </p>
        )}
      </section>

      <section className="sidebar-section">
        <label className="section-label">
          Addresses{' '}
          <span className="section-count">
            {addresses.length} / {MAX_ADDRESSES}
          </span>
        </label>
        <AddressSearch
          onSelect={handleSelect}
          disabled={addresses.length >= MAX_ADDRESSES}
        />

        {addresses.length === 0 && (
          <p className="empty-hint">
            Search for 1–{MAX_ADDRESSES} addresses (workplace, family, gym…). The map will highlight
            the best areas reachable from all of them.
          </p>
        )}

        <ul className="address-list">
          {addresses.map((addr, i) => {
            const entry = isochroneData[addr.id];
            return (
              <li key={addr.id} className="address-item">
                <span
                  className="address-dot"
                  style={{ background: ADDRESS_COLORS[i % ADDRESS_COLORS.length] }}
                >
                  {i + 1}
                </span>
                <span className="address-label">{addr.label}</span>
                <span className="address-status">
                  {!entry || entry.loading ? (
                    <span className="spinner" title="Loading…" />
                  ) : entry.error ? (
                    <span className="status-error" title={entry.error}>&#9888;</span>
                  ) : (
                    <span className="status-ok" title="Loaded">&#10003;</span>
                  )}
                </span>
                <button
                  className="address-remove"
                  onClick={() => onRemoveAddress(addr.id)}
                  title="Remove"
                >
                  &#215;
                </button>
              </li>
            );
          })}
        </ul>

        {addresses.some(a => isochroneData[a.id]?.error) && (
          <div className="error-box">
            {addresses
              .filter(a => isochroneData[a.id]?.error)
              .map(a => (
                <p key={a.id}>
                  <strong>{a.label.split(',')[0]}:</strong> {isochroneData[a.id].error}
                </p>
              ))}
          </div>
        )}
      </section>

      {addresses.length >= 2 && (
        <section className="sidebar-section">
          <div className="insight-box">
            <span className="insight-icon">&#128161;</span>
            <p>
              The <strong>green zone</strong> is where you can reach all {addresses.length} addresses
              in under 15 minutes. Yellower areas add up to 30–60 min.
            </p>
          </div>
        </section>
      )}

      <div className="sidebar-footer">
        Uses{' '}
        <a href="https://valhalla1.openstreetmap.de" target="_blank" rel="noopener noreferrer">
          Valhalla
        </a>{' '}
        &amp;{' '}
        <a href="https://digitransit.fi" target="_blank" rel="noopener noreferrer">
          Digitransit
        </a>{' '}
        routing &bull;{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          © OpenStreetMap
        </a>
      </div>
    </aside>
  );
}
