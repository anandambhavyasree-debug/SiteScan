import { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  LocateFixed,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type {
  BuildingRecord,
  DetectedChangeRegion,
  EarthquakeEvent,
  EonetEvent,
  FirmsHotspot,
  GdacsEvent,
  GeocodeResult,
  MapImageOverlayItem,
  MapMarkerItem,
  MapRectangleItem,
  SatelliteComparisonRecord,
  SavedLocation,
} from '../types';
import {
  earthquakeSeverityColor,
  gdacsAlertColor,
} from '../utils/disasters';
import { DAMAGE_ZONE_COLORS } from '../utils/satelliteChange';
import { LeafletMap, type BaseMapStyle } from './LeafletMap';

interface GlobalMapViewProps {
  earthquakes: EarthquakeEvent[];
  eonetEvents: EonetEvent[];
  gdacsEvents: GdacsEvent[];
  firmsHotspots: FirmsHotspot[];
  records: BuildingRecord[];
  savedLocations: SavedLocation[];
  satComparisons: SatelliteComparisonRecord[];
  focusSatComparison?: SatelliteComparisonRecord | null;
  onRefreshFeeds: () => void;
  loadingFeeds: boolean;
  onSaveMonitoredLocation: (loc: SavedLocation) => Promise<void>;
}

export function GlobalMapView({
  earthquakes,
  eonetEvents,
  gdacsEvents,
  firmsHotspots,
  records,
  savedLocations,
  satComparisons,
  focusSatComparison,
  onRefreshFeeds,
  loadingFeeds,
  onSaveMonitoredLocation,
}: GlobalMapViewProps) {
  const [baseStyle, setBaseStyle] = useState<BaseMapStyle>('osm');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [searchError, setSearchError] = useState('');
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    key: number;
  } | null>(null);
  const [fitBoundsTarget, setFitBoundsTarget] = useState<{
    bounds: [[number, number], [number, number]];
    key: number;
  } | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<GeocodeResult | null>(null);

  const [showQuakes, setShowQuakes] = useState(true);
  const [showEonet, setShowEonet] = useState(true);
  const [showGdacs, setShowGdacs] = useState(true);
  const [showFirms, setShowFirms] = useState(true);
  const [showBuildings, setShowBuildings] = useState(true);
  const [showSaved, setShowSaved] = useState(true);
  const [showSatDamage, setShowSatDamage] = useState(true);
  const [satOverlayMode, setSatOverlayMode] = useState<'heatmap' | 'before' | 'after'>('heatmap');
  const [selectedSatZone, setSelectedSatZone] = useState<{
    record: SatelliteComparisonRecord;
    region: DetectedChangeRegion;
  } | null>(null);
  const [geoStatus, setGeoStatus] = useState('');

  useEffect(() => {
    if (!focusSatComparison) return;
    setShowSatDamage(true);
    setBaseStyle('satellite');
    setFitBoundsTarget({
      bounds: [
        [focusSatComparison.bounds.south, focusSatComparison.bounds.west],
        [focusSatComparison.bounds.north, focusSatComparison.bounds.east],
      ],
      key: Date.now(),
    });
    if (focusSatComparison.regions[0]) {
      setSelectedSatZone({ record: focusSatComparison, region: focusSatComparison.regions[0] });
    }
  }, [focusSatComparison]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchError('');
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
      const payload = await res.json();
      if (!res.ok) {
        setSearchError(payload?.message || 'Search failed. Please retry.');
        setSearchResults([]);
        return;
      }
      setSearchResults(payload.results || []);
      if (!payload.results?.length) {
        setSearchError('No matching geographical locations found.');
      }
    } catch {
      setSearchError('Network error during location search.');
    } finally {
      setSearching(false);
    }
  };

  const flyToLocation = (place: GeocodeResult) => {
    setSelectedPlace(place);
    setFocusTarget({ lat: place.lat, lng: place.lng, zoom: 9, key: Date.now() });
    setSearchResults([]);
  };

  const useCurrentLocation = () => {
    setGeoStatus('');
    if (!navigator.geolocation) {
      setGeoStatus('Geolocation is not supported by this browser.');
      return;
    }
    setGeoStatus('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setFocusTarget({ lat, lng, zoom: 10, key: Date.now() });
        setSelectedPlace({
          id: 'current',
          displayName: `Current Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          lat,
          lng,
          type: 'current',
        });
        setGeoStatus('');
      },
      () => {
        setGeoStatus('Location permission denied or unavailable.');
      }
    );
  };

  const markers = useMemo<MapMarkerItem[]>(() => {
    const out: MapMarkerItem[] = [];

    if (showQuakes) {
      for (const q of earthquakes) {
        out.push({
          id: `q-${q.id}`,
          lat: q.lat,
          lng: q.lng,
          color: earthquakeSeverityColor(q.mag),
          size: q.mag >= 6 ? 18 : q.mag >= 5 ? 15 : 11,
          label: `M${q.mag.toFixed(1)}`,
          category: 'USGS Earthquake',
          popupTitle: q.title,
          popupMeta: `Depth ${q.depthKm.toFixed(1)} km · ${new Date(q.time).toLocaleString()}`,
          popupBody: q.tsunami ? 'Tsunami watch indicator present.' : undefined,
          popupLink: q.url || undefined,
        });
      }
    }

    if (showEonet) {
      for (const ev of eonetEvents) {
        if (ev.lat == null || ev.lng == null) continue;
        const color =
          ev.categoryId === 'wildfires'
            ? '#D64545'
            : ev.categoryId === 'floods'
              ? '#2F6F9F'
              : ev.categoryId === 'severeStorms'
                ? '#F28C28'
                : '#142B45';
        out.push({
          id: `eo-${ev.id}`,
          lat: ev.lat,
          lng: ev.lng,
          color,
          size: 13,
          label: ev.categoryTitle,
          category: `NASA EONET · ${ev.categoryTitle}`,
          popupTitle: ev.title,
          popupMeta: `Observed: ${new Date(ev.date).toLocaleDateString()} · ${ev.status}`,
          popupBody: ev.description || undefined,
          popupLink: ev.sourceUrl || undefined,
        });
      }
    }

    if (showGdacs) {
      for (const g of gdacsEvents) {
        if (g.lat == null || g.lng == null) continue;
        out.push({
          id: `gd-${g.id}`,
          lat: g.lat,
          lng: g.lng,
          color: gdacsAlertColor(g.alertLevel),
          size: 16,
          label: g.alertLevel,
          category: `GDACS ${g.alertLevel} Alert`,
          popupTitle: g.name,
          popupMeta: `${g.country} · ${g.fromDate ? new Date(g.fromDate).toLocaleDateString() : ''}`,
          popupBody: g.severityText || g.description || undefined,
          popupLink: g.sourceUrl,
        });
      }
    }

    if (showFirms) {
      for (const f of firmsHotspots) {
        out.push({
          id: `fm-${f.id}`,
          lat: f.lat,
          lng: f.lng,
          color: '#E11D48',
          size: 9,
          label: 'Hotspot',
          category: 'NASA FIRMS Hotspot',
          popupTitle: `Thermal Hotspot (${f.satellite})`,
          popupMeta: `${f.acqDate} ${f.acqTime} UTC · FRP ${f.frp} MW`,
          popupBody: `Confidence: ${f.confidence}. Satellite hotspots are not always confirmed fires.`,
        });
      }
    }

    if (showBuildings) {
      for (const rec of records) {
        if (rec.latitude == null || rec.longitude == null) continue;
        out.push({
          id: `bld-${rec.id}`,
          lat: rec.latitude,
          lng: rec.longitude,
          color:
            rec.priority.level === 'CRITICAL'
              ? '#D64545'
              : rec.priority.level === 'HIGH'
                ? '#F28C28'
                : '#269B69',
          size: 15,
          label: rec.buildingId,
          category: `SiteScan Building · ${rec.priority.level}`,
          popupTitle: rec.buildingName,
          popupMeta: `${rec.buildingId} · ${rec.disasterType}`,
          popupBody: rec.analysis.damageCategory,
        });
      }
    }

    if (showSaved) {
      for (const loc of savedLocations) {
        if (loc.latitude == null || loc.longitude == null) continue;
        out.push({
          id: `sv-${loc.id}`,
          lat: loc.latitude,
          lng: loc.longitude,
          color: '#142B45',
          size: 12,
          label: loc.label,
          category: 'Saved Monitored Location',
          popupTitle: loc.label,
          popupMeta: loc.address,
        });
      }
    }

    if (showSatDamage) {
      for (const comp of satComparisons) {
        const topPriority = comp.regions[0]?.priority || 'LOW';
        const color =
          topPriority === 'CRITICAL'
            ? '#D64545'
            : topPriority === 'HIGH'
              ? '#F28C28'
              : '#142B45';
        out.push({
          id: `sat-${comp.id}`,
          lat: comp.centerLat,
          lng: comp.centerLng,
          color,
          size: 16,
          label: comp.reportId,
          category: `AI Satellite Damage${comp.isDemo ? ' (DEMO)' : ''}`,
          popupTitle: comp.locationName,
          popupMeta: `${comp.disasterType} · ${comp.beforeImage.observationDate} → ${comp.afterImage.observationDate}`,
          popupBody: `RED: ${comp.metrics.redZones} · ORANGE: ${comp.metrics.orangeZones} · Priority: ${topPriority}`,
          onSelect: () => {
            if (comp.regions[0]) setSelectedSatZone({ record: comp, region: comp.regions[0] });
          },
        });
      }
    }

    return out;
  }, [
    earthquakes,
    eonetEvents,
    gdacsEvents,
    firmsHotspots,
    records,
    savedLocations,
    satComparisons,
    showQuakes,
    showEonet,
    showGdacs,
    showFirms,
    showBuildings,
    showSaved,
    showSatDamage,
  ]);

  const satOverlays = useMemo<MapImageOverlayItem[]>(() => {
    if (!showSatDamage) return [];
    const list: MapImageOverlayItem[] = [];
    for (const comp of satComparisons) {
      const bounds: [[number, number], [number, number]] = [
        [comp.bounds.south, comp.bounds.west],
        [comp.bounds.north, comp.bounds.east],
      ];
      if (satOverlayMode === 'before') {
        list.push({ id: `gm-b-${comp.id}`, bounds, url: comp.beforeImage.dataUrl, opacity: 0.9 });
      } else if (satOverlayMode === 'after') {
        list.push({ id: `gm-a-${comp.id}`, bounds, url: comp.afterImage.dataUrl, opacity: 0.9 });
      } else {
        list.push({ id: `gm-a-${comp.id}`, bounds, url: comp.afterImage.dataUrl, opacity: 0.85 });
        if (comp.heatmapDataUrl) {
          list.push({ id: `gm-h-${comp.id}`, bounds, url: comp.heatmapDataUrl, opacity: 0.7 });
        }
      }
    }
    return list;
  }, [satComparisons, showSatDamage, satOverlayMode]);

  const satRectangles = useMemo<MapRectangleItem[]>(() => {
    if (!showSatDamage) return [];
    const list: MapRectangleItem[] = [];
    for (const comp of satComparisons) {
      for (const region of comp.regions) {
        list.push({
          id: `gm-r-${comp.id}-${region.id}`,
          bounds: [
            [region.bounds.south, region.bounds.west],
            [region.bounds.north, region.bounds.east],
          ],
          color: DAMAGE_ZONE_COLORS[region.severity],
          fillOpacity: region.severity === 'RED' ? 0.16 : 0.08,
          weight: region.severity === 'RED' ? 2 : 1,
          category: `${region.priority} · AI Satellite Zone`,
          popupTitle: region.label,
          popupMeta: `${comp.locationName} · ${comp.beforeImage.observationDate} → ${comp.afterImage.observationDate}`,
          popupBody: region.changeIndicators[0] || region.recommendedAction,
          onSelect: () => setSelectedSatZone({ record: comp, region }),
        });
      }
    }
    return list;
  }, [satComparisons, showSatDamage]);

  const saveSelectedPlace = async () => {
    if (!selectedPlace) return;
    await onSaveMonitoredLocation({
      id: crypto.randomUUID(),
      label: selectedPlace.displayName.split(',')[0].slice(0, 60),
      buildingId: '',
      address: selectedPlace.displayName,
      latitude: Number(selectedPlace.lat.toFixed(6)),
      longitude: Number(selectedPlace.lng.toFixed(6)),
      disasterType: 'Earthquake',
      notes: 'Saved from Global Disaster Map',
      createdAt: new Date().toISOString(),
    });
    setSelectedPlace(null);
  };

  return (
    <div className="space-y-5">
      {/* Top Search & Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#142B45]">
              Global Disaster Map & Location Explorer
            </h2>
            <p className="text-xs text-slate-500">
              Powered by Leaflet, OpenStreetMap, Nominatim, USGS, NASA EONET, GDACS, and SiteScan records.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={useCurrentLocation}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-[#142B45] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span>My Location</span>
            </button>
            <button
              type="button"
              onClick={onRefreshFeeds}
              disabled={loadingFeeds}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#142B45] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingFeeds ? 'animate-spin' : ''}`} />
              <span>Refresh Feeds</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSearch} className="relative flex flex-wrap gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search country, state, city, town, village, or landmark..."
              aria-label="Search geographical location"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-[#142B45]"
            />
          </div>
          <button
            type="submit"
            disabled={searching || query.trim().length < 2}
            className="rounded-lg bg-[#F28C28] px-4 py-2 text-sm font-semibold text-[#142B45] hover:bg-[#D9791C] disabled:opacity-50"
          >
            {searching ? 'Searching...' : 'Search'}
          </button>

          {searchResults.length > 0 && (
            <ul className="absolute left-0 right-0 top-11 z-20 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {searchResults.map((res) => (
                <li key={res.id}>
                  <button
                    type="button"
                    onClick={() => flyToLocation(res)}
                    className="w-full border-b border-slate-100 px-3.5 py-2.5 text-left text-xs hover:bg-[#F4F7FA]"
                  >
                    <span className="font-semibold text-[#142B45]">{res.displayName}</span>
                    <span className="ml-2 font-mono text-slate-400">
                      ({res.lat.toFixed(3)}, {res.lng.toFixed(3)})
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>

        {(searchError || geoStatus) && (
          <p className="text-xs text-slate-600">{searchError || geoStatus}</p>
        )}

        {selectedPlace && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F4F7FA] px-3.5 py-2.5 text-xs">
            <span className="text-[#142B45]">
              Selected: <strong>{selectedPlace.displayName}</strong>{' '}
              <span className="font-mono text-slate-500">
                ({selectedPlace.lat.toFixed(4)}, {selectedPlace.lng.toFixed(4)})
              </span>
            </span>
            <button
              type="button"
              onClick={saveSelectedPlace}
              className="inline-flex items-center gap-1 font-semibold text-[#142B45] hover:text-[#F28C28]"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span>Save for Monitoring</span>
            </button>
          </div>
        )}

        {/* Base map + Layer controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F4F7FA] p-1">
            {([
              ['osm', 'Street Map'],
              ['topo', 'Topographic'],
              ['satellite', 'Satellite'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setBaseStyle(id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  baseStyle === id
                    ? 'bg-white text-[#142B45] shadow-sm'
                    : 'text-slate-600 hover:text-[#142B45]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-700">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={showQuakes} onChange={(e) => setShowQuakes(e.target.checked)} className="accent-[#D64545]" />
              <span>Earthquakes ({earthquakes.length})</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={showEonet} onChange={(e) => setShowEonet(e.target.checked)} className="accent-[#F28C28]" />
              <span>NASA EONET ({eonetEvents.filter((e) => e.lat != null).length})</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={showGdacs} onChange={(e) => setShowGdacs(e.target.checked)} className="accent-[#269B69]" />
              <span>GDACS ({gdacsEvents.filter((e) => e.lat != null).length})</span>
            </label>
            {firmsHotspots.length > 0 && (
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={showFirms} onChange={(e) => setShowFirms(e.target.checked)} className="accent-[#E11D48]" />
                <span>FIRMS ({firmsHotspots.length})</span>
              </label>
            )}
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={showBuildings} onChange={(e) => setShowBuildings(e.target.checked)} className="accent-[#142B45]" />
              <span>Buildings ({records.filter((r) => r.latitude != null).length})</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={showSaved} onChange={(e) => setShowSaved(e.target.checked)} className="accent-[#142B45]" />
              <span>Saved ({savedLocations.filter((l) => l.latitude != null).length})</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-semibold text-[#142B45]">
              <input type="checkbox" checked={showSatDamage} onChange={(e) => setShowSatDamage(e.target.checked)} className="accent-[#D64545]" />
              <span>AI Satellite Damage Detection Layer ({satComparisons.length})</span>
            </label>
          </div>
        </div>
        {showSatDamage && satComparisons.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F4F7FA] px-3 py-2 text-xs">
            <span className="font-medium text-[#142B45]">Satellite Overlay Display:</span>
            <div className="flex items-center gap-1">
              {([
                ['heatmap', 'After + Heatmap'],
                ['before', 'Before Image'],
                ['after', 'After Image'],
              ] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSatOverlayMode(m)}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                    satOverlayMode === m ? 'bg-[#142B45] text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Interactive Leaflet Map */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
        <LeafletMap
          center={[20, 15]}
          zoom={2}
          markers={markers}
          imageOverlays={satOverlays}
          rectangles={satRectangles}
          baseStyle={baseStyle}
          focusTarget={focusTarget}
          fitBoundsTarget={fitBoundsTarget}
          className="h-[520px] w-full rounded-lg"
        />
      </section>

      {/* Selected Satellite Damage Zone Inspector */}
      {selectedSatZone && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-[#D64545]">{selectedSatZone.region.priority}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#142B45]">{selectedSatZone.record.locationName}</span>
                {selectedSatZone.record.isDemo && (
                  <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]">DEMO</span>
                )}
              </div>
              <h3 className="mt-0.5 text-sm font-bold text-[#142B45]">
                {selectedSatZone.region.label}
              </h3>
              <p className="text-xs text-slate-500">
                {selectedSatZone.record.beforeImage.observationDate} → {selectedSatZone.record.afterImage.observationDate} · Confidence: {selectedSatZone.record.metrics.confidenceLevel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSatZone(null)}
              aria-label="Close region details"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#142B45]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="grid grid-cols-2 gap-2 md:col-span-6">
              <div>
                <p className="mb-1 text-[10.5px] font-semibold uppercase text-slate-500">Before</p>
                <img src={selectedSatZone.record.beforeImage.dataUrl} alt="Before disaster" className="h-36 w-full rounded-lg border border-slate-200 object-cover" />
              </div>
              <div>
                <p className="mb-1 text-[10.5px] font-semibold uppercase text-slate-500">After</p>
                <img src={selectedSatZone.record.afterImage.dataUrl} alt="After disaster" className="h-36 w-full rounded-lg border border-slate-200 object-cover" />
              </div>
            </div>
            <div className="space-y-2 text-xs text-slate-700 md:col-span-6">
              <p><strong>Detected Changes:</strong> {selectedSatZone.region.changeIndicators.join('; ')}</p>
              <p><strong>Priority Rationale:</strong> {selectedSatZone.region.priorityReasons[0]}</p>
              <p><strong>Recommended Inspection Action:</strong> {selectedSatZone.region.recommendedAction}</p>
            </div>
          </div>
        </section>
      )}

      {/* Legend */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-[#142B45]">Legend:</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#8B1E24]" /> M6+ / Collapse</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#D64545]" /> Red Alert / Fire / M5+</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#F28C28]" /> Orange Alert / Storm / M4+</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#2F6F9F]" /> Flood / M2.5+</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#269B69]" /> Green / Low Priority</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#142B45]" /> Saved Location</span>
        </div>
        <span className="tabular-nums font-mono text-slate-500">
          {markers.length} plotted points
        </span>
      </section>
    </div>
  );
}
