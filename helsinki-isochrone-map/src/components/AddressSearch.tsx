import { useState, useRef, useEffect } from 'react';
import { searchAddress } from '../services/geocoding';
import type { GeocodingResult } from '../types';

interface Props {
  onSelect: (result: GeocodingResult) => void;
  disabled?: boolean;
}

export default function AddressSearch({ onSelect, disabled }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function handleChange(value: string) {
    setQuery(value);
    clearTimeout(debounce.current);
    if (value.length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    debounce.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchAddress(value);
        setResults(res);
        setOpen(res.length > 0);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 400);
  }

  function handleSelect(result: GeocodingResult) {
    onSelect(result);
    setQuery('');
    setResults([]);
    setOpen(false);
  }

  return (
    <div className="address-search" ref={containerRef}>
      <div className="search-input-wrap">
        <span className="search-icon">&#8982;</span>
        <input
          type="text"
          className="search-input"
          placeholder="Search address in Helsinki…"
          value={query}
          onChange={e => handleChange(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          disabled={disabled}
        />
        {loading && <span className="search-spinner" />}
      </div>
      {open && results.length > 0 && (
        <ul className="search-dropdown">
          {results.map(r => (
            <li key={r.placeId} className="search-result" onMouseDown={() => handleSelect(r)}>
              <span className="search-result-icon">&#128205;</span>
              {r.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
