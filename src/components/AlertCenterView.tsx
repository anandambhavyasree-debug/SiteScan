import { useMemo, useState } from 'react';
import { Bell, ExternalLink, MapPin, Plus, Trash2 } from 'lucide-react';
import type {
  DisasterType,
  EarthquakeEvent,
  EonetEvent,
  GdacsEvent,
  SavedLocation,
} from '../types';
import { DISASTER_TYPES } from '../utils/constants';
import { buildUnifiedAlerts } from '../utils/disasters';
import { validateCoordinates } from '../utils/validation';
import { ConfirmModal } from './ConfirmModal';

interface AlertCenterViewProps {
  earthquakes: EarthquakeEvent[];
  eonetEvents: EonetEvent[];
  gdacsEvents: GdacsEvent[];
  savedLocations: SavedLocation[];
  onSaveLocation: (loc: SavedLocation) => Promise<void>;
  onDeleteLocation: (id: string) => Promise<void>;
}

export function AlertCenterView({
  earthquakes,
  eonetEvents,
  gdacsEvents,
  savedLocations,
  onSaveLocation,
  onDeleteLocation,
}: AlertCenterViewProps) {
  const [kindFilter, setKindFilter] = useState<'ALL' | 'Official Alert' | 'Satellite Observation'>('ALL');
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [disasterType, setDisasterType] = useState<DisasterType>('Earthquake');
  const [formErr, setFormErr] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SavedLocation | null>(null);

  const alerts = useMemo(() => {
    const all = buildUnifiedAlerts(earthquakes, eonetEvents, gdacsEvents);
    return kindFilter === 'ALL' ? all : all.filter((a) => a.kind === kindFilter);
  }, [earthquakes, eonetEvents, gdacsEvents, kindFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    if (!label.trim() || !address.trim()) {
      setFormErr('Name and location address are required.');
      return;
    }
    const coords = validateCoordinates(latStr, lngStr);
    if (!coords.valid) {
      setFormErr(coords.error ?? 'Invalid coordinates.');
      return;
    }
    await onSaveLocation({
      id: crypto.randomUUID(),
      label: label.trim(),
      buildingId: '',
      address: address.trim(),
      latitude: coords.latitude,
      longitude: coords.longitude,
      disasterType,
      notes: 'Saved in Alert Center',
      createdAt: new Date().toISOString(),
    });
    setLabel('');
    setAddress('');
    setLatStr('');
    setLngStr('');
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#142B45]">
            Alert & Notification Center
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Official agency alerts (USGS, GDACS) are separated from satellite observations (NASA EONET). None of these items are AI-generated guesses.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-[#F4F7FA] p-1">
          {(['ALL', 'Official Alert', 'Satellite Observation'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                kindFilter === k
                  ? 'bg-white text-[#142B45] shadow-sm'
                  : 'text-slate-600 hover:text-[#142B45]'
              }`}
            >
              {k === 'ALL' ? 'All Feeds' : k}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Alert Feed */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#142B45]">
              <Bell className="h-4 w-4 text-[#F28C28]" />
              <span>Active & Recent Alerts ({alerts.length})</span>
            </h3>
          </div>

          {alerts.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-[#F4F7FA]/60 px-4 py-10 text-center text-xs text-slate-500">
              No matching official alerts or satellite observations loaded right now.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {alerts.slice(0, 45).map((alert) => {
                const sevColor =
                  alert.severity === 'Red'
                    ? 'text-[#D64545]'
                    : alert.severity === 'Orange'
                      ? 'text-[#B85E0A]'
                      : alert.severity === 'Green'
                        ? 'text-[#269B69]'
                        : 'text-[#1F4F73]';
                return (
                  <li key={alert.id} className="flex items-start justify-between gap-4 py-3.5 text-xs">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-slate-500">
                        <span className={`font-semibold ${sevColor}`}>{alert.severity}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#142B45]">{alert.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{alert.kind}</span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#142B45]">{alert.title}</p>
                      <p className="mt-0.5 text-slate-500">
                        {alert.location} · {new Date(alert.publishedAt).toLocaleString()} · Source: {alert.source}
                      </p>
                    </div>
                    {alert.url && (
                      <a
                        href={alert.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-[#142B45] hover:bg-slate-50 shrink-0"
                      >
                        <span>Source</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Monitored Saved Locations */}
        <div className="space-y-4 lg:col-span-4">
          <form onSubmit={handleSave} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#142B45]">
              <MapPin className="h-4 w-4 text-[#142B45]" />
              <span>Save Location to Monitor</span>
            </h3>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Location name (e.g., Home / Campus)"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#142B45]"
            />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="City, region, or street address"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#142B45]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                inputMode="decimal"
                value={latStr}
                onChange={(e) => setLatStr(e.target.value)}
                placeholder="Latitude (opt.)"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-xs text-[#142B45]"
              />
              <input
                type="text"
                inputMode="decimal"
                value={lngStr}
                onChange={(e) => setLngStr(e.target.value)}
                placeholder="Longitude (opt.)"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-xs text-[#142B45]"
              />
            </div>
            <select
              value={disasterType}
              onChange={(e) => setDisasterType(e.target.value as DisasterType)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#142B45]"
            >
              {DISASTER_TYPES.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            {formErr && <p className="text-xs text-[#D64545]">{formErr}</p>}
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#142B45] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save Location</span>
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-[#142B45]">
              Monitored Locations ({savedLocations.length})
            </h3>
            {savedLocations.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Save locations here or from the Global Disaster Map.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 text-xs">
                {savedLocations.map((loc) => (
                  <li key={loc.id} className="flex items-start justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#142B45]">{loc.label}</p>
                      <p className="truncate text-slate-500">{loc.address}</p>
                      {loc.latitude != null && loc.longitude != null && (
                        <p className="font-mono text-[10.5px] text-slate-400">
                          {loc.latitude}, {loc.longitude}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(loc)}
                      aria-label={`Remove ${loc.label}`}
                      className="text-slate-400 hover:text-[#D64545]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Remove monitored location?"
        description={deleteTarget ? `Remove "${deleteTarget.label}" from saved alerts monitoring?` : ''}
        confirmLabel="Remove"
        onConfirm={async () => {
          if (deleteTarget) await onDeleteLocation(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
