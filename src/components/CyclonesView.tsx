import { useMemo, useState } from 'react';
import { ExternalLink, Search, Wind } from 'lucide-react';
import type {
  EonetEvent,
  GdacsEvent,
  GeocodeResult,
  MapMarkerItem,
  OpenMeteoData,
} from '../types';
import { gdacsAlertColor, wmoCodeToLabel } from '../utils/disasters';
import { LeafletMap } from './LeafletMap';

interface CyclonesViewProps {
  eonetEvents: EonetEvent[];
  gdacsEvents: GdacsEvent[];
}

export function CyclonesView({ eonetEvents, gdacsEvents }: CyclonesViewProps) {
  const [query, setQuery] = useState('Visakhapatnam, India');
  const [weather, setWeather] = useState<OpenMeteoData | null>(null);
  const [placeLabel, setPlaceLabel] = useState('');
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    key: number;
  } | null>(null);

  const stormEonet = useMemo(
    () => eonetEvents.filter((e) => e.categoryId === 'severeStorms'),
    [eonetEvents]
  );
  const cycloneGdacs = useMemo(
    () => gdacsEvents.filter((g) => g.eventType === 'TC'),
    [gdacsEvents]
  );

  const markers: MapMarkerItem[] = useMemo(() => {
    const out: MapMarkerItem[] = [];
    for (const ev of stormEonet) {
      if (ev.lat == null || ev.lng == null) continue;
      out.push({
        id: `tc-eo-${ev.id}`,
        lat: ev.lat,
        lng: ev.lng,
        color: '#F28C28',
        size: 16,
        label: 'Storm',
        category: 'NASA EONET Severe Storm',
        popupTitle: ev.title,
        popupMeta: `Observed ${new Date(ev.date).toLocaleDateString()}`,
        popupLink: ev.sourceUrl || undefined,
      });
    }
    for (const g of cycloneGdacs) {
      if (g.lat == null || g.lng == null) continue;
      out.push({
        id: `tc-gd-${g.id}`,
        lat: g.lat,
        lng: g.lng,
        color: gdacsAlertColor(g.alertLevel),
        size: 18,
        label: g.alertLevel,
        category: `GDACS ${g.alertLevel} Cyclone`,
        popupTitle: g.name,
        popupMeta: g.country,
        popupLink: g.sourceUrl,
      });
    }
    return out;
  }, [stormEonet, cycloneGdacs]);

  const checkWeather = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setLoading(true);
    setErrMsg('');
    try {
      const gRes = await fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`);
      const gJson = await gRes.json();
      const first: GeocodeResult | undefined = gJson.results?.[0];
      if (!first) {
        setErrMsg('Location not found.');
        return;
      }
      const wRes = await fetch(`/api/weather?lat=${first.lat}&lng=${first.lng}`);
      const wJson = await wRes.json();
      if (!wRes.ok) {
        setErrMsg(wJson.message || 'Open-Meteo weather lookup failed.');
        return;
      }
      setPlaceLabel(first.displayName);
      setWeather(wJson.data);
      setFocusTarget({ lat: first.lat, lng: first.lng, zoom: 6, key: Date.now() });
    } catch {
      setErrMsg('Network error loading weather conditions.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#142B45]">
            Cyclone & Weather Monitoring (Open-Meteo + GDACS + NASA EONET)
          </h2>
          <p className="text-xs text-slate-500">
            Check live temperature, wind speed, gusts, rainfall, pressure, and 7-day forecast alongside active storm observations.
          </p>
        </div>

        <form onSubmit={checkWeather} className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search city or coastal location..."
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-[#142B45]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F28C28] px-4 py-2 text-xs font-semibold text-[#142B45] hover:bg-[#D9791C] disabled:opacity-60"
          >
            <Wind className="h-4 w-4" />
            <span>{loading ? 'Loading...' : 'Get Weather & Forecast'}</span>
          </button>
        </form>

        {errMsg && <p className="text-xs text-[#D64545]">{errMsg}</p>}

        {weather && (
          <div className="space-y-4">
            <div className="rounded-lg bg-[#F4F7FA] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <strong className="text-[#142B45]">{placeLabel}</strong>
                <span className="font-mono text-slate-500">
                  Source: Open-Meteo · {weather.current.time} ({weather.timezone})
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
                <div>
                  <p className="text-slate-500">Temperature</p>
                  <p className="mt-0.5 font-display text-xl font-bold tabular-nums text-[#142B45]">
                    {weather.current.temperature_2m}°C
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Wind Speed</p>
                  <p className="mt-0.5 font-display text-xl font-bold tabular-nums text-[#142B45]">
                    {weather.current.wind_speed_10m} km/h
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Wind Gusts</p>
                  <p className="mt-0.5 font-display text-xl font-bold tabular-nums text-[#B85E0A]">
                    {weather.current.wind_gusts_10m} km/h
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Pressure</p>
                  <p className="mt-0.5 font-display text-xl font-bold tabular-nums text-[#142B45]">
                    {Math.round(weather.current.surface_pressure)} hPa
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Condition</p>
                  <p className="mt-1 text-sm font-semibold text-[#142B45]">
                    {wmoCodeToLabel(weather.current.weather_code)}
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Condition</th>
                    <th className="py-2 pr-3">High / Low</th>
                    <th className="py-2 pr-3">Rain</th>
                    <th className="py-2">Max Wind / Gusts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {weather.daily.time.map((day, idx) => (
                    <tr key={day}>
                      <td className="py-2 pr-3 text-[#142B45]">{day}</td>
                      <td className="py-2 pr-3 font-sans text-slate-700">
                        {wmoCodeToLabel(weather.daily.weather_code[idx])}
                      </td>
                      <td className="py-2 pr-3">
                        {weather.daily.temperature_2m_max[idx]}° / {weather.daily.temperature_2m_min[idx]}°C
                      </td>
                      <td className="py-2 pr-3">{weather.daily.precipitation_sum[idx]} mm</td>
                      <td className="py-2">
                        {weather.daily.wind_speed_10m_max[idx]} / {weather.daily.wind_gusts_10m_max[idx]} km/h
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
        <LeafletMap
          center={[15, 80]}
          zoom={3}
          markers={markers}
          baseStyle="osm"
          focusTarget={focusTarget}
          className="h-[400px] w-full rounded-lg"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#142B45]">
            Active Severe Storms — NASA EONET ({stormEonet.length})
          </h3>
          {stormEonet.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No active NASA EONET severe storm events returned.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {stormEonet.map((ev) => (
                <li key={ev.id} className="flex items-start justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold text-[#142B45]">{ev.title}</p>
                    <p className="text-slate-500">{new Date(ev.date).toLocaleDateString()} · {ev.sourceId}</p>
                  </div>
                  {ev.sourceUrl && (
                    <a href={ev.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#1F4F73]">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#142B45]">
            Tropical Cyclone Alerts — GDACS ({cycloneGdacs.length})
          </h3>
          {cycloneGdacs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No active GDACS cyclone alerts returned in the past 30 days.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {cycloneGdacs.map((g) => (
                <li key={g.id} className="flex items-start justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold text-[#142B45]">{g.name}</p>
                    <p className="text-slate-500">{g.country} · {g.alertLevel}</p>
                  </div>
                  <a href={g.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#1F4F73]">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
