import { useState } from 'react';
import { ExternalLink, MapPin, Plus, Trash2 } from 'lucide-react';
import type { BuildingRecord, DisasterType, SavedLocation } from '../types';
import { DISASTER_TYPES } from '../utils/constants';
import { validateCoordinates } from '../utils/validation';
import { ConfirmModal } from './ConfirmModal';

interface LocationsViewProps {
  locations: SavedLocation[];
  records: BuildingRecord[];
  onSaveLocation: (loc: SavedLocation) => Promise<void>;
  onDeleteLocation: (id: string) => Promise<void>;
}

export function LocationsView({
  locations,
  records,
  onSaveLocation,
  onDeleteLocation,
}: LocationsViewProps) {
  const [label, setLabel] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [address, setAddress] = useState('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [disasterType, setDisasterType] = useState<DisasterType>('Earthquake');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SavedLocation | null>(null);

  const recordsWithCoords = records.filter(
    (r) => r.latitude != null && r.longitude != null
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!label.trim() || !address.trim()) {
      setError('Location name and street address are required.');
      return;
    }
    const coords = validateCoordinates(latStr, lngStr);
    if (!coords.valid) {
      setError(coords.error ?? 'Invalid coordinates.');
      return;
    }

    await onSaveLocation({
      id: crypto.randomUUID(),
      label: label.trim(),
      buildingId: buildingId.trim(),
      address: address.trim(),
      latitude: coords.latitude,
      longitude: coords.longitude,
      disasterType,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    });

    setLabel('');
    setBuildingId('');
    setAddress('');
    setLatStr('');
    setLngStr('');
    setNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Honest map configuration notice */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F4F7FA] text-[#142B45]">
            <MapPin className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-[#142B45]">
              Location Management
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">
              Manually record building addresses and verified decimal coordinates below.
              Interactive map tiles are currently not configured in this deployment, so
              SiteScan stores exact user-entered locations only and never generates fake
              coordinates or live disaster pins.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Manual Entry Form */}
        <form
          onSubmit={handleAdd}
          noValidate
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-5"
        >
          <h3 className="text-sm font-semibold text-[#142B45]">
            Add Building Location
          </h3>

          <div>
            <label htmlFor="loc-label" className="block text-xs font-medium text-slate-700">
              Location Name *
            </label>
            <input
              id="loc-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g., Eastside Primary School"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#142B45]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="loc-bld-id" className="block text-xs font-medium text-slate-700">
                Building ID (optional)
              </label>
              <input
                id="loc-bld-id"
                type="text"
                value={buildingId}
                onChange={(e) => setBuildingId(e.target.value)}
                placeholder="BLD-301"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-[#142B45]"
              />
            </div>
            <div>
              <label htmlFor="loc-disaster" className="block text-xs font-medium text-slate-700">
                Hazard Category
              </label>
              <select
                id="loc-disaster"
                value={disasterType}
                onChange={(e) => setDisasterType(e.target.value as DisasterType)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#142B45]"
              >
                {DISASTER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="loc-address" className="block text-xs font-medium text-slate-700">
              Street Address / Landmark *
            </label>
            <input
              id="loc-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="18 Station Road, Ward 7"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#142B45]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="loc-lat" className="block text-xs font-medium text-slate-700">
                Latitude (-90 to 90)
              </label>
              <input
                id="loc-lat"
                type="text"
                inputMode="decimal"
                value={latStr}
                onChange={(e) => setLatStr(e.target.value)}
                placeholder="12.9716"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-[#142B45]"
              />
            </div>
            <div>
              <label htmlFor="loc-lng" className="block text-xs font-medium text-slate-700">
                Longitude (-180 to 180)
              </label>
              <input
                id="loc-lng"
                type="text"
                inputMode="decimal"
                value={lngStr}
                onChange={(e) => setLngStr(e.target.value)}
                placeholder="77.5946"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-[#142B45]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="loc-notes" className="block text-xs font-medium text-slate-700">
              Access Notes
            </label>
            <textarea
              id="loc-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Gate status, road clearance, landmark details..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#142B45]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#D64545]">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#142B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1D3B5E]"
          >
            <Plus className="h-4 w-4" />
            <span>Save Location</span>
          </button>
        </form>

        {/* Saved Locations Directory */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="text-sm font-semibold text-[#142B45]">
              Saved Manual Locations ({locations.length})
            </h3>
            {locations.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-[#F4F7FA]/60 px-4 py-8 text-center text-sm text-slate-500">
                No manual locations saved yet. Enter an address or coordinates on the left.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {locations.map((loc) => (
                  <li key={loc.id} className="flex items-start justify-between gap-4 py-3.5">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#142B45]">
                        {loc.label}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">{loc.address}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {loc.buildingId && (
                          <>
                            <span className="font-mono">{loc.buildingId}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{loc.disasterType}</span>
                        {loc.latitude != null && loc.longitude != null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-[#142B45]">
                              {loc.latitude}, {loc.longitude}
                            </span>
                            <a
                              href={`https://www.openstreetmap.org/?mlat=${loc.latitude}&mlon=${loc.longitude}#map=16/${loc.latitude}/${loc.longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#1F4F73] hover:underline"
                            >
                              <span>Verify externally</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </>
                        )}
                      </div>
                      {loc.notes && (
                        <p className="mt-1 text-xs text-slate-500">{loc.notes}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(loc)}
                      aria-label={`Delete location ${loc.label}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-[#FDF2F2] hover:text-[#D64545]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Coordinates from analyzed records */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="text-sm font-semibold text-[#142B45]">
              Coordinates from Assessed Buildings ({recordsWithCoords.length})
            </h3>
            {recordsWithCoords.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                When you include latitude and longitude during Building Analysis, those
                verified coordinates also appear here.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 text-xs">
                {recordsWithCoords.map((rec) => (
                  <li key={rec.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <span className="font-medium text-[#142B45]">
                        {rec.buildingName}
                      </span>
                      <span className="ml-2 font-mono text-slate-500">
                        {rec.buildingId}
                      </span>
                      <p className="text-slate-500">{rec.location}</p>
                    </div>
                    <span className="font-mono tabular-nums text-[#142B45] whitespace-nowrap">
                      {rec.latitude}, {rec.longitude}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete saved location?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.label}" from your saved location directory?`
            : ''
        }
        confirmLabel="Delete Location"
        onConfirm={async () => {
          if (deleteTarget) await onDeleteLocation(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
