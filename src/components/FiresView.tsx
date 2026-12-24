import { useMemo, useState } from 'react';
import { ExternalLink, Flame, Info } from 'lucide-react';
import type { EonetEvent, FirmsHotspot, MapMarkerItem } from '../types';
import {
  buildGibsTileUrl,
  getDaysAgoIsoDate,
  GIBS_LAYERS,
} from '../utils/disasters';
import { LeafletMap } from './LeafletMap';

interface FiresViewProps {
  eonetEvents: EonetEvent[];
  firmsHotspots: FirmsHotspot[];
  firmsConfigured: boolean;
  firmsMessage: string;
}

export function FiresView({
  eonetEvents,
  firmsHotspots,
  firmsConfigured,
  firmsMessage,
}: FiresViewProps) {
  const [showThermalOverlay, setShowThermalOverlay] = useState(true);
  const wildfires = useMemo(
    () => eonetEvents.filter((e) => e.categoryId === 'wildfires'),
    [eonetEvents]
  );

  const thermalLayer = GIBS_LAYERS.find(
    (l) => l.id === 'VIIRS_SNPP_Thermal_Anomalies_375m_All'
  )!;
  const overlayUrl = showThermalOverlay
    ? buildGibsTileUrl(thermalLayer, getDaysAgoIsoDate(1))
    : null;

  const markers: MapMarkerItem[] = useMemo(() => {
    const out: MapMarkerItem[] = [];
    for (const ev of wildfires) {
      if (ev.lat == null || ev.lng == null) continue;
      out.push({
        id: `wf-${ev.id}`,
        lat: ev.lat,
        lng: ev.lng,
        color: '#D64545',
        size: 14,
        label: 'Wildfire',
        category: 'NASA EONET Wildfire',
        popupTitle: ev.title,
        popupMeta: `Observed ${new Date(ev.date).toLocaleDateString()} · ${ev.sourceId}`,
        popupLink: ev.sourceUrl || undefined,
      });
    }
    for (const f of firmsHotspots) {
      out.push({
        id: f.id,
        lat: f.lat,
        lng: f.lng,
        color: '#F28C28',
        size: 9,
        label: 'Hotspot',
        category: 'NASA FIRMS Thermal Hotspot',
        popupTitle: `${f.satellite} Hotspot`,
        popupMeta: `${f.acqDate} ${f.acqTime} UTC · FRP ${f.frp} MW`,
        popupBody: `Confidence: ${f.confidence}. Not every satellite hotspot is a confirmed wildfire.`,
      });
    }
    return out;
  }, [wildfires, firmsHotspots]);

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#142B45]">
              Forest Fire & Thermal Hotspot Monitoring
            </h2>
            <p className="text-xs text-slate-500">
              Combines NASA EONET active wildfire observations with NASA GIBS VIIRS thermal overlays and optional NASA FIRMS hotspot feeds.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={showThermalOverlay}
              onChange={(e) => setShowThermalOverlay(e.target.checked)}
              className="accent-[#D64545]"
            />
            <span>Show VIIRS Thermal Anomalies Layer</span>
          </label>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg bg-[#F4F7FA] p-3.5 text-xs text-slate-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#142B45]" />
          <div>
            <strong className="text-[#142B45]">
              NASA FIRMS Status: {firmsConfigured ? 'Connected' : 'Optional Key Not Configured'}
            </strong>
            <p className="mt-0.5">
              {firmsConfigured
                ? `Loaded ${firmsHotspots.length} recent VIIRS thermal hotspot observations.`
                : firmsMessage ||
                  'Add a free NASA_FIRMS_MAP_KEY in Settings > Secrets to retrieve CSV hotspot detections. Satellite thermal anomalies do not confirm active uncontrolled fires.'}
            </p>
          </div>
        </div>
      </section>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
        <LeafletMap
          center={[20, 10]}
          zoom={2}
          markers={markers}
          baseStyle="osm"
          overlayTileUrl={overlayUrl}
          overlayOpacity={0.85}
          className="h-[460px] w-full rounded-lg"
        />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-[#D64545]" />
          <h3 className="text-sm font-semibold text-[#142B45]">
            Active Wildfire Observations — NASA EONET ({wildfires.length})
          </h3>
        </div>
        {wildfires.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No active NASA EONET wildfire events are currently returned.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Event</th>
                  <th className="py-2 pr-3">Coordinates</th>
                  <th className="py-2 pr-3">Observation Date</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 text-right">Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {wildfires.slice(0, 50).map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 pr-3 font-medium text-[#142B45]">{ev.title}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500">
                      {ev.lat != null && ev.lng != null
                        ? `${ev.lat.toFixed(2)}, ${ev.lng.toFixed(2)}`
                        : 'Regional'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500">
                      {new Date(ev.date).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{ev.sourceId}</td>
                    <td className="py-2.5 text-right">
                      {ev.sourceUrl && (
                        <a href={ev.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#1F4F73] hover:underline">
                          <ExternalLink className="inline h-3.5 w-3.5" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
