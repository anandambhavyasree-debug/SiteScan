import type {
  AssistantLanguage,
  EarthquakeEvent,
  EonetEvent,
  GdacsEvent,
} from '../types';

export interface GibsLayerSpec {
  id: string;
  label: string;
  description: string;
  tileMatrixSet: string;
  ext: 'jpg' | 'png';
  maxZoom: number;
  resolution: string;
  source: string;
  supportsDate: boolean;
}

export const GIBS_LAYERS: GibsLayerSpec[] = [
  {
    id: 'VIIRS_SNPP_CorrectedReflectance_TrueColor',
    label: 'VIIRS True Color (SNPP)',
    description: 'Daily natural-color satellite reflectance from Suomi NPP VIIRS.',
    tileMatrixSet: 'GoogleMapsCompatible_Level9',
    ext: 'jpg',
    maxZoom: 9,
    resolution: '~375m–250m',
    source: 'NASA EOSDIS GIBS / Suomi NPP VIIRS',
    supportsDate: true,
  },
  {
    id: 'MODIS_Terra_CorrectedReflectance_TrueColor',
    label: 'MODIS Terra True Color',
    description: 'Daily global natural-color imagery from NASA Terra MODIS.',
    tileMatrixSet: 'GoogleMapsCompatible_Level9',
    ext: 'jpg',
    maxZoom: 9,
    resolution: '~250m',
    source: 'NASA EOSDIS GIBS / Terra MODIS',
    supportsDate: true,
  },
  {
    id: 'VIIRS_SNPP_Thermal_Anomalies_375m_All',
    label: 'Thermal Anomalies & Fires (375m)',
    description: 'Overlay showing satellite-detected thermal anomalies (not every hotspot is a confirmed fire).',
    tileMatrixSet: 'GoogleMapsCompatible_Level8',
    ext: 'png',
    maxZoom: 8,
    resolution: '375m',
    source: 'NASA EOSDIS GIBS / VIIRS',
    supportsDate: true,
  },
  {
    id: 'MODIS_Terra_CorrectedReflectance_Bands721',
    label: 'MODIS False Color (Flood/Burn Scars)',
    description: 'Bands 7-2-1 highlight water/flood extent (dark blue/black), burn scars (red/brown), and vegetation (green).',
    tileMatrixSet: 'GoogleMapsCompatible_Level9',
    ext: 'jpg',
    maxZoom: 9,
    resolution: '~250m',
    source: 'NASA EOSDIS GIBS / Terra MODIS',
    supportsDate: true,
  },
  {
    id: 'IMERG_Precipitation_Rate',
    label: 'Precipitation Rate (GPM IMERG)',
    description: 'Satellite-estimated global precipitation intensity overlay.',
    tileMatrixSet: 'GoogleMapsCompatible_Level6',
    ext: 'png',
    maxZoom: 6,
    resolution: '~10km',
    source: 'NASA EOSDIS GIBS / GPM IMERG',
    supportsDate: true,
  },
];

export function buildGibsTileUrl(layer: GibsLayerSpec, isoDate: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
    ? isoDate
    : getDaysAgoIsoDate(2);
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer.id}/default/${safeDate}/${layer.tileMatrixSet}/{z}/{y}/{x}.${layer.ext}`;
}

export function getDaysAgoIsoDate(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function wmoCodeToLabel(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1 || code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 65) return 'Rain';
  if (code === 66 || code === 67) return 'Freezing rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code === 95) return 'Thunderstorm';
  if (code === 96 || code === 99) return 'Severe thunderstorm / hail';
  return 'Variable conditions';
}

export function earthquakeSeverityColor(mag: number): string {
  if (mag >= 6) return '#8B1E24';
  if (mag >= 5) return '#D64545';
  if (mag >= 4) return '#F28C28';
  if (mag >= 2.5) return '#2F6F9F';
  return '#269B69';
}

export function gdacsAlertColor(level: string): string {
  const l = level.toLowerCase();
  if (l === 'red') return '#D64545';
  if (l === 'orange') return '#F28C28';
  return '#269B69';
}

export function filterEarthquakes(
  events: EarthquakeEvent[],
  minMag: number,
  search: string
): EarthquakeEvent[] {
  const q = search.trim().toLowerCase();
  return events
    .filter((e) => e.mag >= minMag)
    .filter((e) =>
      q ? `${e.title} ${e.place}`.toLowerCase().includes(q) : true
    )
    .sort((a, b) => b.time - a.time);
}

export interface UnifiedAlert {
  id: string;
  category: string;
  title: string;
  location: string;
  severity: 'Red' | 'Orange' | 'Green' | 'Advisory';
  kind: 'Official Alert' | 'Satellite Observation';
  publishedAt: string;
  source: string;
  url: string | null;
  lat: number | null;
  lng: number | null;
}

export function buildUnifiedAlerts(
  quakes: EarthquakeEvent[],
  eonet: EonetEvent[],
  gdacs: GdacsEvent[]
): UnifiedAlert[] {
  const items: UnifiedAlert[] = [];

  for (const g of gdacs) {
    const level = g.alertLevel?.toLowerCase();
    items.push({
      id: g.id,
      category:
        g.eventType === 'EQ'
          ? 'Earthquake'
          : g.eventType === 'FL'
            ? 'Flood'
            : g.eventType === 'TC'
              ? 'Cyclone'
              : g.eventType === 'TS'
                ? 'Tsunami'
                : g.eventType === 'WF'
                  ? 'Wildfire'
                  : g.eventType === 'VO'
                    ? 'Volcano'
                    : g.eventType === 'DR'
                      ? 'Drought'
                      : 'Disaster',
      title: g.name,
      location: g.country,
      severity: level === 'red' ? 'Red' : level === 'orange' ? 'Orange' : 'Green',
      kind: 'Official Alert',
      publishedAt: g.fromDate || new Date().toISOString(),
      source: g.source,
      url: g.sourceUrl,
      lat: g.lat,
      lng: g.lng,
    });
  }

  for (const q of quakes.filter((x) => x.mag >= 4.5 || x.tsunami)) {
    items.push({
      id: `usgs-${q.id}`,
      category: q.tsunami ? 'Earthquake / Tsunami Watch' : 'Earthquake',
      title: `M ${q.mag.toFixed(1)} — ${q.place}`,
      location: q.place,
      severity: q.mag >= 6 || q.tsunami ? 'Red' : q.mag >= 5 ? 'Orange' : 'Advisory',
      kind: 'Official Alert',
      publishedAt: new Date(q.time).toISOString(),
      source: q.source,
      url: q.url,
      lat: q.lat,
      lng: q.lng,
    });
  }

  for (const ev of eonet.slice(0, 40)) {
    items.push({
      id: `eonet-${ev.id}`,
      category: ev.categoryTitle,
      title: ev.title,
      location:
        ev.lat != null && ev.lng != null
          ? `${ev.lat.toFixed(2)}, ${ev.lng.toFixed(2)}`
          : 'Regional',
      severity:
        ev.categoryId === 'wildfires' || ev.categoryId === 'severeStorms'
          ? 'Orange'
          : 'Advisory',
      kind: 'Satellite Observation',
      publishedAt: ev.date,
      source: `${ev.source} (${ev.sourceId})`,
      url: ev.sourceUrl,
      lat: ev.lat,
      lng: ev.lng,
    });
  }

  return items.sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );
}

export const LANGUAGE_OPTIONS: Array<{
  code: AssistantLanguage;
  label: string;
  nativeLabel: string;
  bcp47: string;
}> = [
  { code: 'en', label: 'English', nativeLabel: 'English', bcp47: 'en-US' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', bcp47: 'te-IN' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', bcp47: 'hi-IN' },
];

export const OTHER_DISASTER_CATEGORIES: Array<{
  id: string;
  label: string;
  eonetCategory?: string;
  gdacsCode?: string;
  note: string;
}> = [
  {
    id: 'tsunamis',
    label: 'Tsunamis',
    gdacsCode: 'TS',
    note: 'Shows official GDACS tsunami alerts and USGS earthquakes flagged with tsunami potential.',
  },
  {
    id: 'landslides',
    label: 'Landslides',
    eonetCategory: 'landslides',
    note: 'NASA EONET observed landslide events. Ground-level slope failures may not appear immediately.',
  },
  {
    id: 'droughts',
    label: 'Droughts',
    eonetCategory: 'drought',
    gdacsCode: 'DR',
    note: 'Official GDACS drought alerts and NASA EONET drought observations.',
  },
  {
    id: 'severe-storms',
    label: 'Severe Storms',
    eonetCategory: 'severeStorms',
    gdacsCode: 'TC',
    note: 'Tropical cyclones and severe storm systems tracked via NASA EONET and GDACS.',
  },
  {
    id: 'thunderstorms',
    label: 'Thunderstorms',
    note: 'No free global thunderstorm-cell feed is connected; check live thunderstorm WMO conditions for any city in Cyclone Monitoring or Open-Meteo forecasts.',
  },
  {
    id: 'lightning',
    label: 'Lightning',
    note: 'Real-time global lightning-strike networks typically require commercial feeds. Always verify local meteorological advisories.',
  },
  {
    id: 'extreme-heat',
    label: 'Extreme Heat',
    eonetCategory: 'tempExtremes',
    note: 'NASA EONET temperature extreme observations when active. Pair with Open-Meteo 7-day max temperatures.',
  },
  {
    id: 'cold-waves',
    label: 'Cold Waves',
    eonetCategory: 'tempExtremes',
    note: 'NASA EONET temperature extreme observations and snow events when reported.',
  },
  {
    id: 'avalanches',
    label: 'Avalanches',
    eonetCategory: 'snow',
    note: 'Avalanche risk depends on local snowpack surveys. Check national avalanche warning centers; related snow events from NASA EONET are listed when available.',
  },
  {
    id: 'volcanoes',
    label: 'Volcanic Eruptions',
    eonetCategory: 'volcanoes',
    gdacsCode: 'VO',
    note: 'Active volcanic eruption observations from NASA EONET and GDACS.',
  },
  {
    id: 'industrial',
    label: 'Industrial Accidents',
    note: 'No verified free global real-time industrial-accident API is integrated. Never assume absence of alerts means no incident. Use Building Damage Assessment to log local incidents.',
  },
];

export async function extractVideoKeyframes(
  file: File,
  maxFrames = 3
): Promise<Array<{ name: string; dataUrl: string; timestampSec: number }>> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    const cleanup = () => {
      URL.revokeObjectURL(url);
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('This video format cannot be decoded by your browser.'));
    };

    video.onloadedmetadata = async () => {
      try {
        const duration = Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : 1;
        const count = Math.min(maxFrames, duration < 1 ? 1 : maxFrames);
        const canvas = document.createElement('canvas');
        const targetWidth = Math.min(960, video.videoWidth || 640);
        const scale = (video.videoWidth || 640) > 0 ? targetWidth / (video.videoWidth || 640) : 1;
        canvas.width = Math.max(320, Math.round((video.videoWidth || 640) * scale));
        canvas.height = Math.max(240, Math.round((video.videoHeight || 480) * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Unable to extract video frames.');

        const frames: Array<{ name: string; dataUrl: string; timestampSec: number }> = [];
        for (let i = 0; i < count; i++) {
          const ts = Math.min(
            Math.max(0.1, (duration * (i + 0.5)) / count),
            Math.max(0.1, duration - 0.1)
          );
          await new Promise<void>((resSeek, rejSeek) => {
            const timeout = setTimeout(() => rejSeek(new Error('Frame seek timeout.')), 5000);
            video.onseeked = () => {
              clearTimeout(timeout);
              resSeek();
            };
            video.currentTime = ts;
          });
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          frames.push({
            name: `${file.name} @ ${ts.toFixed(1)}s`,
            dataUrl: canvas.toDataURL('image/jpeg', 0.82),
            timestampSec: Number(ts.toFixed(1)),
          });
        }
        cleanup();
        resolve(frames);
      } catch (err) {
        cleanup();
        reject(err instanceof Error ? err : new Error('Video frame extraction failed.'));
      }
    };
  });
}
