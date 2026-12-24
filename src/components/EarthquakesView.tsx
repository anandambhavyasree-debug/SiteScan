import { useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
import type { EarthquakeEvent, MapMarkerItem } from '../types';
import {
  earthquakeSeverityColor,
  filterEarthquakes,
} from '../utils/disasters';
import { LeafletMap } from './LeafletMap';

interface EarthquakesViewProps {
  events: EarthquakeEvent[];
  loading: boolean;
  error: string | null;
  fetchedAt: string | null;
  range: 'day' | 'week' | 'month';
  onRangeChange: (r: 'day' | 'week' | 'month') => void;
  onRefresh: () => void;
}

export function EarthquakesView({
  events,
  loading,
  error,
  fetchedAt,
  range,
  onRangeChange,
  onRefresh,
}: EarthquakesViewProps) {
  const [minMag, setMinMag] = useState(2.5);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<EarthquakeEvent | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    key: number;
  } | null>(null);

  const filtered = useMemo(
    () => filterEarthquakes(events, minMag, search),
    [events, minMag, search]
  );

  const markers: MapMarkerItem[] = useMemo(
    () =>
      filtered.map((q) => ({
        id: q.id,
        lat: q.lat,
        lng: q.lng,
        color: earthquakeSeverityColor(q.mag),
        size: q.mag >= 6 ? 18 : q.mag >= 5 ? 15 : 11,
        label: `M${q.mag.toFixed(1)}`,
        category: q.tsunami ? 'Earthquake · Tsunami Flag' : 'USGS Earthquake',
        popupTitle: q.title,
        popupMeta: `Depth ${q.depthKm.toFixed(1)} km · ${new Date(q.time).toLocaleString()}`,
        popupLink: q.url || undefined,
        onSelect: () => setSelected(q),
      })),
    [filtered]
  );

  const maxMag = filtered.reduce((acc, q) => Math.max(acc, q.mag), 0);
  const tsunamiCount = filtered.filter((q) => q.tsunami).length;

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#142B45]">
              Global Earthquake Monitoring (USGS)
            </h2>
            <p className="text-xs text-slate-500">
              Official GeoJSON feed from the USGS Earthquake Hazards Program
              {fetchedAt ? ` · Updated ${new Date(fetchedAt).toLocaleTimeString()}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#142B45] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Feed</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by region, country, or city..."
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-[#142B45]"
            />
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Date range"
              value={range}
              onChange={(e) => onRangeChange(e.target.value as 'day' | 'week' | 'month')}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
            >
              <option value="day">Past 24 hours</option>
              <option value="week">Past 7 days</option>
              <option value="month">Past 30 days</option>
            </select>
          </div>
          <div className="md:col-span-4 flex items-center gap-3">
            <label htmlFor="min-mag" className="text-xs font-medium text-slate-700 whitespace-nowrap">
              Min Mag: <span className="font-mono">{minMag.toFixed(1)}</span>
            </label>
            <input
              id="min-mag"
              type="range"
              min={0}
              max={7}
              step={0.5}
              value={minMag}
              onChange={(e) => setMinMag(Number(e.target.value))}
              className="flex-1 accent-[#D64545]"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg bg-[#F4F7FA] p-3">
            <p className="text-slate-500">Matching Events</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#142B45]">
              {filtered.length}
            </p>
          </div>
          <div className="rounded-lg bg-[#F4F7FA] p-3">
            <p className="text-slate-500">Strongest Magnitude</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#D64545]">
              {filtered.length > 0 ? `M ${maxMag.toFixed(1)}` : '—'}
            </p>
          </div>
          <div className="rounded-lg bg-[#F4F7FA] p-3">
            <p className="text-slate-500">Tsunami Flagged</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#B85E0A]">
              {tsunamiCount}
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-[#F3C6C6] bg-[#FDF2F2] p-4 text-xs text-[#9B1C1C]">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
        <LeafletMap
          center={[15, 20]}
          zoom={2}
          markers={markers}
          baseStyle="osm"
          focusTarget={focusTarget}
          className="h-[400px] w-full rounded-lg"
        />
      </div>

      {selected && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs text-slate-500">
                USGS Event ID: {selected.id} · {selected.status}
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-[#142B45]">
                {selected.title}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Epicentre: <span className="font-mono">{selected.lat.toFixed(4)}, {selected.lng.toFixed(4)}</span> · Depth:{' '}
                <span className="font-mono">{selected.depthKm.toFixed(1)} km</span> ·{' '}
                {new Date(selected.time).toLocaleString()}
              </p>
            </div>
            {selected.url && (
              <a
                href={selected.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#142B45] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E]"
              >
                <span>USGS Event Page</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-[#F4F7FA] text-xs font-medium text-slate-600">
              <tr>
                <th className="px-4 py-3">Mag</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Depth</th>
                <th className="px-4 py-3">Epicentre</th>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.slice(0, 60).map((q) => (
                <tr key={q.id} className="hover:bg-[#F4F7FA]/60">
                  <td className="px-4 py-2.5 font-mono text-xs font-bold tabular-nums" style={{ color: earthquakeSeverityColor(q.mag) }}>
                    M {q.mag.toFixed(1)}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-medium text-[#142B45]">
                    {q.place}
                    {q.tsunami && (
                      <span className="ml-2 text-[11px] font-semibold text-[#D64545]">
                        Tsunami flag
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                    {q.depthKm.toFixed(1)} km
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-500">
                    {q.lat.toFixed(2)}, {q.lng.toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(q.time).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(q);
                        setFocusTarget({ lat: q.lat, lng: q.lng, zoom: 6, key: Date.now() });
                      }}
                      className="text-xs font-semibold text-[#1F4F73] hover:underline"
                    >
                      Locate
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && !loading && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                    No earthquakes match the current filter criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
