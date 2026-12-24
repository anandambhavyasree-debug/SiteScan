import { useMemo, useState } from 'react';
import { ExternalLink, Info } from 'lucide-react';
import type {
  EarthquakeEvent,
  EonetEvent,
  GdacsEvent,
  MapMarkerItem,
} from '../types';
import { OTHER_DISASTER_CATEGORIES } from '../utils/disasters';
import { LeafletMap } from './LeafletMap';

interface OtherDisastersViewProps {
  earthquakes: EarthquakeEvent[];
  eonetEvents: EonetEvent[];
  gdacsEvents: GdacsEvent[];
}

export function OtherDisastersView({
  earthquakes,
  eonetEvents,
  gdacsEvents,
}: OtherDisastersViewProps) {
  const [activeId, setActiveId] = useState(OTHER_DISASTER_CATEGORIES[0].id);
  const spec =
    OTHER_DISASTER_CATEGORIES.find((c) => c.id === activeId) ??
    OTHER_DISASTER_CATEGORIES[0];

  const items = useMemo(() => {
    const out: Array<{
      id: string;
      title: string;
      meta: string;
      severity: string;
      source: string;
      lat: number | null;
      lng: number | null;
      url: string | null;
    }> = [];

    if (spec.id === 'tsunamis') {
      for (const q of earthquakes.filter((e) => e.tsunami)) {
        out.push({
          id: q.id,
          title: q.title,
          meta: new Date(q.time).toLocaleString(),
          severity: 'Tsunami Watch Flag',
          source: q.source,
          lat: q.lat,
          lng: q.lng,
          url: q.url,
        });
      }
    }

    if (spec.gdacsCode) {
      for (const g of gdacsEvents.filter((x) => x.eventType === spec.gdacsCode)) {
        out.push({
          id: g.id,
          title: g.name,
          meta: `${g.country} · ${g.fromDate ? new Date(g.fromDate).toLocaleDateString() : ''}`,
          severity: g.alertLevel,
          source: g.source,
          lat: g.lat,
          lng: g.lng,
          url: g.sourceUrl,
        });
      }
    }

    if (spec.eonetCategory) {
      for (const ev of eonetEvents.filter((e) => e.categoryId === spec.eonetCategory)) {
        out.push({
          id: ev.id,
          title: ev.title,
          meta: `${ev.status} · ${new Date(ev.date).toLocaleDateString()}`,
          severity: 'Observed',
          source: `${ev.source} (${ev.sourceId})`,
          lat: ev.lat,
          lng: ev.lng,
          url: ev.sourceUrl,
        });
      }
    }

    return out;
  }, [spec, earthquakes, eonetEvents, gdacsEvents]);

  const markers: MapMarkerItem[] = useMemo(
    () =>
      items
        .filter((i) => i.lat != null && i.lng != null)
        .map((i) => ({
          id: i.id,
          lat: i.lat as number,
          lng: i.lng as number,
          color: '#142B45',
          size: 14,
          label: spec.label,
          category: spec.label,
          popupTitle: i.title,
          popupMeta: `${i.severity} · ${i.source}`,
          popupLink: i.url || undefined,
        })),
    [items, spec.label]
  );

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#142B45]">
            Additional Disaster Monitoring Categories
          </h2>
          <p className="text-xs text-slate-500">
            Covering tsunamis, landslides, droughts, severe storms, thunderstorms, lightning, extreme heat, cold waves, avalanches, volcanic eruptions, and industrial accidents.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {OTHER_DISASTER_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveId(cat.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeId === cat.id
                  ? 'bg-[#142B45] text-white'
                  : 'bg-[#F4F7FA] text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex items-start gap-2.5 rounded-lg bg-[#F4F7FA] p-3.5 text-xs text-slate-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#142B45]" />
          <span>{spec.note}</span>
        </div>
      </section>

      {markers.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
          <LeafletMap
            center={[20, 10]}
            zoom={2}
            markers={markers}
            baseStyle="osm"
            className="h-[360px] w-full rounded-lg"
          />
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-[#142B45]">
          {spec.label} ({items.length})
        </h3>
        {items.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No active official events returned for {spec.label} in the currently loaded free public feeds. No events have been fabricated.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {items.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold text-[#142B45]">{item.title}</p>
                  <p className="mt-0.5 text-slate-500">
                    {item.meta} · Severity: <strong className="text-[#142B45]">{item.severity}</strong> · Source: {item.source}
                  </p>
                </div>
                {item.url && (
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-[#1F4F73] shrink-0">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
