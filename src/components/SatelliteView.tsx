import { useState } from 'react';
import { Calendar, Info, Layers, Search } from 'lucide-react';
import type { GeocodeResult } from '../types';
import {
  buildGibsTileUrl,
  getDaysAgoIsoDate,
  GIBS_LAYERS,
} from '../utils/disasters';
import { LeafletMap } from './LeafletMap';

export function SatelliteView() {
  const [layerId, setLayerId] = useState(GIBS_LAYERS[0].id);
  const [afterDate, setAfterDate] = useState(getDaysAgoIsoDate(2));
  const [beforeDate, setBeforeDate] = useState(getDaysAgoIsoDate(14));
  const [opacity, setOpacity] = useState(0.9);
  const [compareMode, setCompareMode] = useState(false);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    key: number;
  } | null>(null);

  const selectedLayer =
    GIBS_LAYERS.find((l) => l.id === layerId) ?? GIBS_LAYERS[0];
  const primaryTileUrl = buildGibsTileUrl(selectedLayer, afterDate);
  const beforeTileUrl = buildGibsTileUrl(selectedLayer, beforeDate);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    const res = await fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`);
    if (res.ok) {
      const payload = await res.json();
      setResults(payload.results || []);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#142B45]">
              Satellite Imagery Monitoring (NASA GIBS)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Explore true-color, false-color flood/burn scar, thermal anomaly, and precipitation
              Earth observation layers by date.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#F4F7FA] p-1">
            <button
              type="button"
              onClick={() => setCompareMode(false)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                !compareMode ? 'bg-white text-[#142B45] shadow-sm' : 'text-slate-600'
              }`}
            >
              Single Date View
            </button>
            <button
              type="button"
              onClick={() => setCompareMode(true)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                compareMode ? 'bg-white text-[#142B45] shadow-sm' : 'text-slate-600'
              }`}
            >
              Before / After Compare
            </button>
          </div>
        </div>

        {/* Layer + Dates + Opacity */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-5">
            <label htmlFor="gibs-layer" className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Layers className="h-3.5 w-3.5" />
              <span>Observation Layer</span>
            </label>
            <select
              id="gibs-layer"
              value={layerId}
              onChange={(e) => setLayerId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
            >
              {GIBS_LAYERS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label} ({l.resolution})
                </option>
              ))}
            </select>
          </div>

          {compareMode && (
            <div className="md:col-span-2">
              <label htmlFor="gibs-before" className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Calendar className="h-3.5 w-3.5" />
                <span>Before Date</span>
              </label>
              <input
                id="gibs-before"
                type="date"
                max={getDaysAgoIsoDate(1)}
                value={beforeDate}
                onChange={(e) => setBeforeDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-[#142B45]"
              />
            </div>
          )}

          <div className={compareMode ? 'md:col-span-2' : 'md:col-span-3'}>
            <label htmlFor="gibs-after" className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Calendar className="h-3.5 w-3.5" />
              <span>{compareMode ? 'After Date' : 'Observation Date'}</span>
            </label>
            <input
              id="gibs-after"
              type="date"
              max={getDaysAgoIsoDate(1)}
              value={afterDate}
              onChange={(e) => setAfterDate(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-[#142B45]"
            />
          </div>

          <div className={compareMode ? 'md:col-span-3' : 'md:col-span-4'}>
            <label htmlFor="gibs-opacity" className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>Overlay Opacity</span>
              <span className="font-mono tabular-nums">{Math.round(opacity * 100)}%</span>
            </label>
            <input
              id="gibs-opacity"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="mt-3 w-full accent-[#F28C28]"
            />
          </div>
        </div>

        {/* Location jump */}
        <form onSubmit={handleSearch} className="relative flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump satellite map to any region, city, or country..."
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-[#142B45]"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#142B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E]"
          >
            Go to Location
          </button>
          {results.length > 0 && (
            <ul className="absolute left-0 right-0 top-11 z-20 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {results.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusTarget({ lat: r.lat, lng: r.lng, zoom: 6, key: Date.now() });
                      setResults([]);
                    }}
                    className="w-full border-b border-slate-100 px-3.5 py-2 text-left text-xs hover:bg-[#F4F7FA]"
                  >
                    {r.displayName}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
      </section>

      {/* Maps */}
      {compareMode ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
            <div className="mb-2 flex items-center justify-between px-2 text-xs">
              <span className="font-semibold text-[#142B45]">Before Observation</span>
              <span className="font-mono text-slate-500">{beforeDate}</span>
            </div>
            <LeafletMap
              center={[20, 78]}
              zoom={4}
              baseStyle="osm"
              overlayTileUrl={beforeTileUrl}
              overlayOpacity={opacity}
              focusTarget={focusTarget}
              className="h-[440px] w-full rounded-lg"
            />
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
            <div className="mb-2 flex items-center justify-between px-2 text-xs">
              <span className="font-semibold text-[#142B45]">After Observation</span>
              <span className="font-mono text-slate-500">{afterDate}</span>
            </div>
            <LeafletMap
              center={[20, 78]}
              zoom={4}
              baseStyle="osm"
              overlayTileUrl={primaryTileUrl}
              overlayOpacity={opacity}
              focusTarget={focusTarget}
              className="h-[440px] w-full rounded-lg"
            />
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
          <LeafletMap
            center={[20, 78]}
            zoom={4}
            baseStyle="osm"
            overlayTileUrl={primaryTileUrl}
            overlayOpacity={opacity}
            focusTarget={focusTarget}
            className="h-[520px] w-full rounded-lg"
          />
        </div>
      )}

      {/* Honest Data Source & Resolution Note */}
      <section className="flex items-start gap-3 rounded-xl border border-slate-200 bg-[#F4F7FA] p-4 text-xs leading-relaxed text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#142B45]" />
        <div>
          <p className="font-semibold text-[#142B45]">
            {selectedLayer.source} · Spatial Resolution: {selectedLayer.resolution} · Selected Date: {afterDate}
          </p>
          <p className="mt-0.5">
            {selectedLayer.description} Satellite observations are daily or composited Earth-observation products—they are not live video and may have cloud cover, latency, or zoom limits (max WMTS level {selectedLayer.maxZoom}).
          </p>
        </div>
      </section>
    </div>
  );
}
