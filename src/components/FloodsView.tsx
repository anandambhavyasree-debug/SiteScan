import { useMemo, useState } from 'react';
import { CloudRain, ExternalLink, Search } from 'lucide-react';
import type {
  EonetEvent,
  GdacsEvent,
  GeocodeResult,
  MapMarkerItem,
  OpenMeteoData,
} from '../types';
import {
  buildGibsTileUrl,
  gdacsAlertColor,
  getDaysAgoIsoDate,
  GIBS_LAYERS,
  wmoCodeToLabel,
} from '../utils/disasters';
import { LeafletMap } from './LeafletMap';

interface FloodsViewProps {
  eonetEvents: EonetEvent[];
  gdacsEvents: GdacsEvent[];
}

export function FloodsView({ eonetEvents, gdacsEvents }: FloodsViewProps) {
  const [query, setQuery] = useState('Hyderabad, India');
  const [weather, setWeather] = useState<OpenMeteoData | null>(null);
  const [placeName, setPlaceName] = useState('');
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [weatherError, setWeatherError] = useState('');
  const [showPrecipOverlay, setShowPrecipOverlay] = useState(true);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    key: number;
  } | null>(null);

  const floodEonet = useMemo(
    () => eonetEvents.filter((e) => e.categoryId === 'floods'),
    [eonetEvents]
  );
  const floodGdacs = useMemo(
    () => gdacsEvents.filter((g) => g.eventType === 'FL'),
    [gdacsEvents]
  );

  const precipLayer = GIBS_LAYERS.find((l) => l.id === 'IMERG_Precipitation_Rate')!;
  const precipUrl = showPrecipOverlay
    ? buildGibsTileUrl(precipLayer, getDaysAgoIsoDate(2))
    : null;

  const markers: MapMarkerItem[] = useMemo(() => {
    const out: MapMarkerItem[] = [];
    for (const ev of floodEonet) {
      if (ev.lat == null || ev.lng == null) continue;
      out.push({
        id: `fl-eo-${ev.id}`,
        lat: ev.lat,
        lng: ev.lng,
        color: '#2F6F9F',
        size: 14,
        label: 'Flood',
        category: 'NASA EONET Flood Observation',
        popupTitle: ev.title,
        popupMeta: new Date(ev.date).toLocaleDateString(),
        popupLink: ev.sourceUrl || undefined,
      });
    }
    for (const g of floodGdacs) {
      if (g.lat == null || g.lng == null) continue;
      out.push({
        id: `fl-gd-${g.id}`,
        lat: g.lat,
        lng: g.lng,
        color: gdacsAlertColor(g.alertLevel),
        size: 16,
        label: g.alertLevel,
        category: `GDACS ${g.alertLevel} Flood Alert`,
        popupTitle: g.name,
        popupMeta: g.country,
        popupLink: g.sourceUrl,
      });
    }
    return out;
  }, [floodEonet, floodGdacs]);

  const checkRainfall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setLoadingWeather(true);
    setWeatherError('');
    try {
      const geoRes = await fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`);
      const geoJson = await geoRes.json();
      const first: GeocodeResult | undefined = geoJson.results?.[0];
      if (!first) {
        setWeatherError('Location not found. Try a city or town name.');
        return;
      }
      const wRes = await fetch(`/api/weather?lat=${first.lat}&lng=${first.lng}`);
      const wJson = await wRes.json();
      if (!wRes.ok) {
        setWeatherError(wJson.message || 'Could not load Open-Meteo rainfall forecast.');
        return;
      }
      setPlaceName(first.displayName);
      setWeather(wJson.data);
      setFocusTarget({ lat: first.lat, lng: first.lng, zoom: 6, key: Date.now() });
    } catch {
      setWeatherError('Network error while checking rainfall data.');
    } finally {
      setLoadingWeather(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#142B45]">
              Flood Monitoring & Rainfall Outlook
            </h2>
            <p className="text-xs text-slate-500">
              Combines reported flood alerts (GDACS / NASA EONET) with Open-Meteo rainfall forecasts. Predicted rainfall is distinct from confirmed flooding.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={showPrecipOverlay}
              onChange={(e) => setShowPrecipOverlay(e.target.checked)}
              className="accent-[#2F6F9F]"
            />
            <span>Show GPM IMERG Precipitation Layer</span>
          </label>
        </div>

        <form onSubmit={checkRainfall} className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Check rainfall forecast for any city or village..."
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-[#142B45]"
            />
          </div>
          <button
            type="submit"
            disabled={loadingWeather}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#142B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E] disabled:opacity-60"
          >
            <CloudRain className="h-4 w-4" />
            <span>{loadingWeather ? 'Loading...' : 'Check Rainfall'}</span>
          </button>
        </form>

        {weatherError && <p className="text-xs text-[#D64545]">{weatherError}</p>}

        {weather && (
          <div className="rounded-lg bg-[#F4F7FA] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#142B45]">{placeName}</span>
              <span className="font-mono text-slate-500">
                Forecast Source: Open-Meteo · {weather.current.time}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div>
                <p className="text-slate-500">Current Precipitation</p>
                <p className="mt-0.5 font-display text-lg font-bold tabular-nums text-[#2F6F9F]">
                  {weather.current.precipitation} mm
                </p>
              </div>
              <div>
                <p className="text-slate-500">Humidity</p>
                <p className="mt-0.5 font-display text-lg font-bold tabular-nums text-[#142B45]">
                  {weather.current.relative_humidity_2m}%
                </p>
              </div>
              <div>
                <p className="text-slate-500">Condition</p>
                <p className="mt-0.5 text-sm font-semibold text-[#142B45]">
                  {wmoCodeToLabel(weather.current.weather_code)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Next 7d Rainfall Sum</p>
                <p className="mt-0.5 font-display text-lg font-bold tabular-nums text-[#142B45]">
                  {weather.daily.precipitation_sum.reduce((a, b) => a + (b || 0), 0).toFixed(1)} mm
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
        <LeafletMap
          center={[18, 78]}
          zoom={3}
          markers={markers}
          baseStyle="osm"
          overlayTileUrl={precipUrl}
          overlayOpacity={0.6}
          focusTarget={focusTarget}
          className="h-[420px] w-full rounded-lg"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#142B45]">
            Official Flood Alerts — GDACS ({floodGdacs.length})
          </h3>
          {floodGdacs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No active GDACS flood alerts were returned for the past 30 days (or feed temporarily unavailable).
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {floodGdacs.map((g) => (
                <li key={g.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#142B45]">{g.name}</p>
                    <p className="text-slate-500">
                      {g.country} · Alert: <strong style={{ color: gdacsAlertColor(g.alertLevel) }}>{g.alertLevel}</strong>
                    </p>
                  </div>
                  <a href={g.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#1F4F73] hover:underline shrink-0">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#142B45]">
            Reported Flood Observations — NASA EONET ({floodEonet.length})
          </h3>
          {floodEonet.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No open NASA EONET flood events are currently listed in the active window.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {floodEonet.map((ev) => (
                <li key={ev.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#142B45]">{ev.title}</p>
                    <p className="text-slate-500">
                      {ev.status} · Observed {new Date(ev.date).toLocaleDateString()} · {ev.sourceId}
                    </p>
                  </div>
                  {ev.sourceUrl && (
                    <a href={ev.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#1F4F73] hover:underline shrink-0">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
