import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Camera,
  Globe2,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  BuildingRecord,
  EarthquakeEvent,
  EonetEvent,
  GdacsEvent,
  MapMarkerItem,
  NavSection,
} from '../types';
import {
  DAMAGE_COLORS,
  DAMAGE_SHORT_LABELS,
  HERO_BANNER_IMAGE,
  PRIORITY_META,
} from '../utils/constants';
import {
  buildUnifiedAlerts,
  earthquakeSeverityColor,
  gdacsAlertColor,
} from '../utils/disasters';
import { computeDashboardStats } from '../utils/validation';
import { LeafletMap } from './LeafletMap';
import { SafeImage } from './SafeImage';

interface DashboardViewProps {
  records: BuildingRecord[];
  earthquakes: EarthquakeEvent[];
  eonetEvents: EonetEvent[];
  gdacsEvents: GdacsEvent[];
  feedsLoading: boolean;
  feedsUpdatedAt: string | null;
  onRefreshFeeds: () => void;
  onNavigate: (section: NavSection) => void;
  onInspectRecord: (recordId: string) => void;
}

export function DashboardView({
  records,
  earthquakes,
  eonetEvents,
  gdacsEvents,
  feedsLoading,
  feedsUpdatedAt,
  onRefreshFeeds,
  onNavigate,
  onInspectRecord,
}: DashboardViewProps) {
  const [timelineFilter, setTimelineFilter] = useState<'ALL' | 'Earthquake' | 'Flood' | 'Wildfire' | 'Storm'>('ALL');
  const stats = computeDashboardStats(records);

  const floodsCount =
    eonetEvents.filter((e) => e.categoryId === 'floods').length +
    gdacsEvents.filter((g) => g.eventType === 'FL').length;
  const cyclonesCount =
    eonetEvents.filter((e) => e.categoryId === 'severeStorms').length +
    gdacsEvents.filter((g) => g.eventType === 'TC').length;
  const firesCount = eonetEvents.filter((e) => e.categoryId === 'wildfires').length;

  const pieData = stats.damageDistribution
    .filter((item) => item.count > 0)
    .map((item) => ({
      name: DAMAGE_SHORT_LABELS[item.name],
      fullName: item.name,
      value: item.count,
      color: DAMAGE_COLORS[item.name],
    }));

  const globalBreakdown = [
    { name: 'Quakes', count: earthquakes.length, color: '#D64545' },
    { name: 'Fires', count: firesCount, color: '#F28C28' },
    { name: 'Storms', count: cyclonesCount, color: '#142B45' },
    { name: 'Floods', count: floodsCount, color: '#2F6F9F' },
    { name: 'Buildings', count: stats.totalAnalyzed, color: '#269B69' },
  ];

  const mapMarkers = useMemo<MapMarkerItem[]>(() => {
    const out: MapMarkerItem[] = [];
    for (const q of earthquakes.slice(0, 60)) {
      out.push({
        id: `dq-${q.id}`,
        lat: q.lat,
        lng: q.lng,
        color: earthquakeSeverityColor(q.mag),
        size: q.mag >= 5 ? 14 : 10,
        label: `M${q.mag.toFixed(1)}`,
        category: 'USGS Earthquake',
        popupTitle: q.title,
        popupMeta: new Date(q.time).toLocaleDateString(),
        popupLink: q.url || undefined,
      });
    }
    for (const ev of eonetEvents.slice(0, 40)) {
      if (ev.lat == null || ev.lng == null) continue;
      out.push({
        id: `de-${ev.id}`,
        lat: ev.lat,
        lng: ev.lng,
        color: ev.categoryId === 'wildfires' ? '#D64545' : ev.categoryId === 'floods' ? '#2F6F9F' : '#F28C28',
        size: 11,
        label: ev.categoryTitle,
        category: `NASA EONET · ${ev.categoryTitle}`,
        popupTitle: ev.title,
        popupMeta: new Date(ev.date).toLocaleDateString(),
        popupLink: ev.sourceUrl || undefined,
      });
    }
    for (const g of gdacsEvents.slice(0, 30)) {
      if (g.lat == null || g.lng == null) continue;
      out.push({
        id: `dg-${g.id}`,
        lat: g.lat,
        lng: g.lng,
        color: gdacsAlertColor(g.alertLevel),
        size: 14,
        label: g.alertLevel,
        category: `GDACS ${g.alertLevel}`,
        popupTitle: g.name,
        popupMeta: g.country,
        popupLink: g.sourceUrl,
      });
    }
    return out;
  }, [earthquakes, eonetEvents, gdacsEvents]);

  const timeline = useMemo(() => {
    const all = buildUnifiedAlerts(earthquakes, eonetEvents, gdacsEvents);
    return all
      .filter((item) => {
        if (timelineFilter === 'ALL') return true;
        return item.category.toLowerCase().includes(timelineFilter.toLowerCase());
      })
      .slice(0, 8);
  }, [earthquakes, eonetEvents, gdacsEvents, timelineFilter]);

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 bg-[#142B45]">
        <SafeImage
          src={HERO_BANNER_IMAGE}
          alt="Post-disaster structural engineers inspecting a damaged concrete building exterior"
          className="absolute inset-0 h-full w-full object-cover object-center"
          fallbackLabel="SiteScan Global Operations"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0D1E31]/95 via-[#142B45]/84 to-[#142B45]/45"
          aria-hidden="true"
        />
        <div className="relative z-10 flex min-h-[16rem] flex-col justify-center px-6 py-8 sm:px-8 sm:py-10 lg:max-w-3xl">
          <p className="text-xs font-medium tracking-wide text-[#F28C28]">
            AI-Powered Disaster Intelligence & Emergency Response
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold leading-tight text-white sm:text-3xl">
            See Disasters. Understand Damage. Prioritize Response.
          </h2>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-200">
            Combine real global feeds from USGS, NASA EONET, GDACS, NASA GIBS, and Open-Meteo
            with AI building damage screening and multilingual voice triage.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#F28C28] px-5 py-2.5 text-sm font-semibold text-[#142B45] transition-colors hover:bg-[#D9791C] whitespace-nowrap shrink-0"
            >
              <Globe2 className="h-4 w-4" />
              <span>Open Global Map</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analyze')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
            >
              <Camera className="h-4 w-4" />
              <span>Assess Building</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
            >
              <MessageSquare className="h-4 w-4" />
              <span>AI Chatbot</span>
            </button>
          </div>
        </div>
      </section>

      {stats.immediateLifeSafetyFlags > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#F3C6C6] bg-[#FDF2F2] px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D64545]" />
            <div>
              <p className="text-sm font-semibold text-[#9B1C1C]">
                {stats.immediateLifeSafetyFlags}{' '}
                {stats.immediateLifeSafetyFlags === 1 ? 'building flagged' : 'buildings flagged'} for
                immediate human emergency response
              </p>
              <p className="text-xs text-[#7F1D1D]">
                Trapped or injured persons were reported. Contact emergency services directly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('priorities')}
            className="rounded-lg bg-[#D64545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B93838]"
          >
            View Priorities
          </button>
        </div>
      )}

      {/* Global + Local KPI Strip */}
      <section aria-label="Disaster intelligence metrics" className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
        {[
          { label: 'Recent Earthquakes', value: earthquakes.length, sub: 'USGS API (7d)', color: 'text-[#D64545]', go: 'earthquakes' as NavSection },
          { label: 'Active Fires', value: firesCount, sub: 'NASA EONET', color: 'text-[#B85E0A]', go: 'fires' as NavSection },
          { label: 'Flood Events', value: floodsCount, sub: 'EONET + GDACS', color: 'text-[#2F6F9F]', go: 'floods' as NavSection },
          { label: 'Cyclones / Storms', value: cyclonesCount, sub: 'EONET + GDACS', color: 'text-[#142B45]', go: 'cyclones' as NavSection },
          { label: 'Buildings Analyzed', value: stats.totalAnalyzed, sub: 'Local SiteScan', color: 'text-[#269B69]', go: 'analyze' as NavSection },
          { label: 'Pending Inspections', value: stats.pendingAssessments, sub: 'Review queue', color: 'text-[#142B45]', go: 'priorities' as NavSection },
        ].map((m) => (
          <button
            key={m.label}
            type="button"
            onClick={() => onNavigate(m.go)}
            className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#F28C28]"
          >
            <p className="text-xs font-medium text-slate-600">{m.label}</p>
            <p className={`mt-2 font-display text-2xl font-bold tabular-nums ${m.color}`}>
              {feedsLoading && m.go !== 'analyze' && m.go !== 'priorities' ? '…' : m.value}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">{m.sub}</p>
          </button>
        ))}
      </section>

      {/* Live Map Preview + Timeline */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#142B45]">
                Global Disaster Overview Map
              </h3>
              <p className="text-xs text-slate-500">
                {feedsUpdatedAt
                  ? `Public feeds updated ${new Date(feedsUpdatedAt).toLocaleTimeString()}`
                  : 'Loading official feeds...'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefreshFeeds}
                disabled={feedsLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#142B45] hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${feedsLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#142B45] hover:text-[#F28C28]"
              >
                <span>Full Map</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <LeafletMap
            center={[18, 15]}
            zoom={2}
            markers={mapMarkers}
            baseStyle="osm"
            className="h-[340px] w-full rounded-lg"
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#142B45]">
              <Activity className="h-4 w-4 text-[#D64545]" />
              <span>Recent Event Timeline</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-semibold text-[#142B45] hover:text-[#F28C28]"
            >
              All Alerts
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(['ALL', 'Earthquake', 'Wildfire', 'Storm', 'Flood'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setTimelineFilter(f)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  timelineFilter === f
                    ? 'bg-[#142B45] text-white'
                    : 'bg-[#F4F7FA] text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <ul className="mt-3 flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[290px]">
            {timeline.length === 0 ? (
              <li className="py-10 text-center text-xs text-slate-500">
                No matching events available in current public feeds.
              </li>
            ) : (
              timeline.map((item) => (
                <li key={item.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 text-slate-500">
                    <span className="font-medium text-[#142B45]">{item.category}</span>
                    <span className="font-mono text-[10.5px] tabular-nums">
                      {new Date(item.publishedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate font-medium text-slate-800">{item.title}</p>
                  <p className="text-[11px] text-slate-400">{item.source}</p>
                </li>
              ))
            )}
          </ul>
        </div>
      </section>

      {/* Charts + Priority Distribution */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h3 className="text-base font-semibold text-[#142B45]">
            Loaded Events & Assessments Breakdown
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Actual counts from live USGS, NASA EONET, GDACS, and local SiteScan storage
          </p>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={globalBreakdown} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={42}>
                  {globalBreakdown.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h3 className="text-base font-semibold text-[#142B45]">
            Building Damage Distribution
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Visible damage categories across locally analyzed buildings
          </p>
          {pieData.length === 0 ? (
            <div className="mt-4 flex h-56 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-[#F4F7FA]/60 px-6 text-center">
              <p className="text-sm font-medium text-[#142B45]">
                No building assessments recorded yet
              </p>
              <button
                type="button"
                onClick={() => onNavigate('analyze')}
                className="mt-3 rounded-lg bg-[#142B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E]"
              >
                Assess First Building
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
              <div className="h-56 w-full sm:w-3/5">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={80} paddingAngle={2}>
                      {pieData.map((entry) => (
                        <Cell key={entry.fullName} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="w-full space-y-2 text-xs sm:w-2/5">
                {pieData.map((e) => (
                  <li key={e.fullName} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: e.color }} />
                      {e.name}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{e.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Emergency Priority Strip + Recent Assessments */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[#142B45]">
            Emergency Priority Distribution (Assessed Buildings)
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('priorities')}
            className="text-xs font-semibold text-[#142B45] hover:text-[#F28C28]"
          >
            Open Priorities
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.priorityDistribution.map((item) => {
            const meta = PRIORITY_META[item.level];
            const pct = stats.totalAnalyzed > 0 ? Math.round((item.count / stats.totalAnalyzed) * 100) : 0;
            return (
              <div key={item.level} className="rounded-lg bg-[#F4F7FA] p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                  <span className="font-mono text-slate-500">{pct}%</span>
                </div>
                <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[#142B45]">
                  {item.count}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: meta.color }} />
                </div>
              </div>
            );
          })}
        </div>

        {records.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h4 className="text-xs font-semibold text-slate-500">Recent Assessment History</h4>
            <ul className="mt-2 divide-y divide-slate-100 text-xs">
              {records.slice(0, 4).map((rec) => (
                <li key={rec.id} className="flex items-center justify-between gap-3 py-2">
                  <button
                    type="button"
                    onClick={() => onInspectRecord(rec.id)}
                    className="text-left hover:underline"
                  >
                    <span className="font-semibold text-[#142B45]">{rec.buildingName}</span>
                    <span className="ml-2 font-mono text-slate-500">{rec.buildingId}</span>
                  </button>
                  <span className={`font-mono font-semibold ${PRIORITY_META[rec.priority.level].textClass}`}>
                    {rec.priority.level}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
