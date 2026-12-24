import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_DOC_MIMES = new Set(['application/pdf']);

const ALLOWED_DISASTER_TYPES = new Set([
  'Earthquake',
  'Flood',
  'Cyclone',
  'Fire',
  'Landslide',
]);

const ALLOWED_LANGUAGES: Record<string, string> = {
  en: 'English',
  te: 'Telugu (తెలుగు)',
  hi: 'Hindi (हिन्दी)',
};

const DAMAGE_CATEGORIES = [
  'No Visible Damage',
  'Minor Visible Damage',
  'Moderate Visible Damage',
  'Severe Visible Damage',
  'Possible Partial or Complete Collapse',
] as const;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PDF_BYTES = 8 * 1024 * 1024;

// Simple in-memory cache to protect free public APIs from rate limits
interface CacheEntry {
  expiresAt: number;
  payload: unknown;
}
const responseCache = new Map<string, CacheEntry>();

function getCached<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return hit.payload as T;
}

function setCached(key: string, payload: unknown, ttlMs: number): void {
  if (responseCache.size > 150) {
    const firstKey = responseCache.keys().next().value;
    if (firstKey) responseCache.delete(firstKey);
  }
  responseCache.set(key, { expiresAt: Date.now() + ttlMs, payload });
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 10000
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SiteScan-DisasterIntelligence/2.0',
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`Upstream returned HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs = 10000
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SiteScan-DisasterIntelligence/2.0' },
    });
    if (!res.ok) {
      throw new Error(`Upstream returned HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function classifyApiError(err: unknown): {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message:
        'The AI service has temporarily reached its quota or rate limit. Please wait a moment and try again, or verify your API billing tier in Settings > Secrets.',
      retryable: true,
    };
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('401') ||
    lower.includes('unauthorized')
  ) {
    return {
      status: 403,
      code: 'AUTH_ERROR',
      message:
        'The AI service could not verify access. Please check that GEMINI_API_KEY is properly configured in Settings > Secrets.',
      retryable: false,
    };
  }

  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 502,
      code: 'MODEL_NOT_FOUND',
      message:
        'The configured AI vision model was not found. Please retry shortly or contact the administrator.',
      retryable: false,
    };
  }

  if (
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return {
      status: 503,
      code: 'NETWORK_ERROR',
      message:
        'Network connection to the AI service was interrupted. Please check your connection and try again.',
      retryable: true,
    };
  }

  return {
    status: 502,
    code: 'AI_SERVICE_ERROR',
    message: 'AI analysis could not be completed right now. Please try again.',
    retryable: true,
  };
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const classified = classifyApiError(err);
      if (!classified.retryable || classified.status === 429 || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError;
}

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    damageCategory: {
      type: 'string',
      enum: [...DAMAGE_CATEGORIES],
      description: 'Best visual classification strictly from what is visible in the photograph.',
    },
    confidenceLevel: {
      type: 'string',
      enum: ['High', 'Medium', 'Low'],
      description: 'Model confidence in the visible surface classification.',
    },
    confidenceScore: {
      type: 'integer',
      minimum: 0,
      maximum: 100,
      description: 'Numeric visual classification certainty estimate (0-100).',
    },
    summary: {
      type: 'string',
      description: 'Concise 2-3 sentence plain-language summary of visible building condition.',
    },
    visibleIndicators: {
      type: 'array',
      description: 'Checklist of the eight visible post-disaster indicators.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          present: { type: 'boolean' },
          severity: { type: 'string', enum: ['None', 'Minor', 'Moderate', 'Severe'] },
          evidence: { type: 'string' },
        },
        required: ['label', 'present', 'severity', 'evidence'],
      },
    },
    observations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific factual observations visible in the image.',
    },
    imageEvidence: {
      type: 'array',
      items: { type: 'string' },
      description: 'Concrete spatial locations and visual cues in the photo supporting the classification.',
    },
    recommendedAction: {
      type: 'string',
      description: 'Recommended next professional inspection or triage action. Never declare the building structurally safe.',
    },
    limitations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific visual and engineering limitations of relying solely on this photograph.',
    },
  },
  required: [
    'damageCategory',
    'confidenceLevel',
    'confidenceScore',
    'summary',
    'visibleIndicators',
    'observations',
    'imageEvidence',
    'recommendedAction',
    'limitations',
  ],
};

function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function parseFiniteNumber(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '24mb' }));

  app.get('/api/health', (_req, res) => {
    const aiConfigured = Boolean(getGeminiClient());
    const firmsKey = process.env.NASA_FIRMS_MAP_KEY?.trim();
    const firmsConfigured = Boolean(firmsKey);
    res.json({ ok: true, aiConfigured, firmsConfigured });
  });

  // --- Official USGS Earthquake GeoJSON API ---
  app.get('/api/earthquakes', async (req, res) => {
    const rangeParam = String(req.query.range || 'week').toLowerCase();
    const minMagParam = String(req.query.minmag || 'all').toLowerCase();

    const feedMap: Record<string, string> = {
      hour: 'all_hour',
      day: minMagParam === '4.5' ? '4.5_day' : minMagParam === '2.5' ? '2.5_day' : 'all_day',
      week: minMagParam === '4.5' ? '4.5_week' : minMagParam === '2.5' ? '2.5_week' : '2.5_week',
      month: minMagParam === '4.5' ? '4.5_month' : '2.5_month',
    };
    const feedName = feedMap[rangeParam] || '2.5_week';
    const cacheKey = `usgs:${feedName}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const url = `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${feedName}.geojson`;
      const raw = (await fetchJsonWithTimeout(url)) as {
        metadata?: { title?: string; generated?: number; count?: number };
        features?: Array<{
          id: string;
          properties: Record<string, unknown>;
          geometry: { coordinates: [number, number, number] };
        }>;
      };

      const events = (raw.features || [])
        .filter((f) => Array.isArray(f.geometry?.coordinates))
        .map((f) => ({
          id: f.id,
          title: String(f.properties.title || 'Earthquake event'),
          mag: typeof f.properties.mag === 'number' ? f.properties.mag : 0,
          place: String(f.properties.place || 'Unknown location'),
          time: typeof f.properties.time === 'number' ? f.properties.time : Date.now(),
          updated: typeof f.properties.updated === 'number' ? f.properties.updated : null,
          depthKm: typeof f.geometry.coordinates[2] === 'number' ? f.geometry.coordinates[2] : 0,
          lng: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
          tsunami: Boolean(f.properties.tsunami),
          alert: typeof f.properties.alert === 'string' ? f.properties.alert : null,
          felt: typeof f.properties.felt === 'number' ? f.properties.felt : null,
          url: typeof f.properties.url === 'string' ? f.properties.url : null,
          status: typeof f.properties.status === 'string' ? f.properties.status : 'reviewed',
          source: 'USGS Earthquake API',
        }));

      const payload = {
        events,
        source: 'USGS Earthquake Hazards Program',
        sourceUrl: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php',
        feedName,
        fetchedAt: new Date().toISOString(),
        available: true,
      };
      setCached(cacheKey, payload, 2 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        events: [],
        available: false,
        source: 'USGS Earthquake Hazards Program',
        message: 'Unable to reach the official USGS earthquake feed right now. No events were fabricated.',
        detail: err instanceof Error ? err.message : 'Upstream error',
        fetchedAt: new Date().toISOString(),
      });
    }
  });

  // --- NASA EONET v3 API (free, no API key required) ---
  app.get('/api/eonet', async (req, res) => {
    const rawCat = String(req.query.category || 'all');
    const allowedCats = new Set([
      'all',
      'wildfires',
      'floods',
      'severeStorms',
      'volcanoes',
      'landslides',
      'drought',
      'tempExtremes',
      'snow',
      'earthquakes',
    ]);
    const category = allowedCats.has(rawCat) ? rawCat : 'all';
    const rawDays = Number(req.query.days);
    const days = Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 365 ? Math.round(rawDays) : 60;
    const status = req.query.status === 'closed' ? 'closed' : 'open';
    const cacheKey = `eonet:${category}:${days}:${status}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const qs = new URLSearchParams({
        status,
        days: String(days),
        limit: '80',
      });
      if (category !== 'all') {
        qs.set('category', category);
      }
      const url = `https://eonet.gsfc.nasa.gov/api/v3/events?${qs.toString()}`;
      const raw = (await fetchJsonWithTimeout(url, {}, 12000)) as {
        events?: Array<{
          id: string;
          title: string;
          description?: string;
          link?: string;
          closed?: string | null;
          categories?: Array<{ id: string; title: string }>;
          sources?: Array<{ id: string; url: string }>;
          geometry?: Array<{
            date: string;
            type: string;
            coordinates: number[] | number[][];
            magnitudeValue?: number | null;
            magnitudeUnit?: string | null;
          }>;
        }>;
      };

      const events = (raw.events || []).map((ev) => {
        const latestGeo = ev.geometry && ev.geometry.length > 0
          ? ev.geometry[ev.geometry.length - 1]
          : null;
        let lat: number | null = null;
        let lng: number | null = null;
        if (latestGeo && Array.isArray(latestGeo.coordinates)) {
          if (latestGeo.type === 'Point' && typeof latestGeo.coordinates[0] === 'number') {
            lng = latestGeo.coordinates[0];
            lat = typeof latestGeo.coordinates[1] === 'number' ? latestGeo.coordinates[1] : null;
          } else if (
            latestGeo.type === 'Polygon' &&
            Array.isArray(latestGeo.coordinates[0]) &&
            Array.isArray(latestGeo.coordinates[0][0])
          ) {
            const pt = latestGeo.coordinates[0][0] as unknown as number[];
            lng = typeof pt[0] === 'number' ? pt[0] : null;
            lat = typeof pt[1] === 'number' ? pt[1] : null;
          }
        }
        return {
          id: ev.id,
          title: ev.title,
          description: ev.description || '',
          categoryId: ev.categories?.[0]?.id || 'other',
          categoryTitle: ev.categories?.[0]?.title || 'Natural Event',
          date: latestGeo?.date || new Date().toISOString(),
          closed: ev.closed || null,
          status: ev.closed ? 'Historical' : 'Active Observation',
          lat,
          lng,
          magnitudeValue: latestGeo?.magnitudeValue ?? null,
          magnitudeUnit: latestGeo?.magnitudeUnit ?? null,
          sourceUrl: ev.sources?.[0]?.url || ev.link || null,
          sourceId: ev.sources?.[0]?.id || 'NASA EONET',
          source: 'NASA EONET v3',
        };
      });

      const payload = {
        events,
        source: 'NASA Earth Observatory Natural Event Tracker (EONET v3)',
        sourceUrl: 'https://eonet.gsfc.nasa.gov/',
        fetchedAt: new Date().toISOString(),
        available: true,
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        events: [],
        available: false,
        source: 'NASA EONET v3',
        message: 'Unable to reach NASA EONET right now. No events were fabricated.',
        detail: err instanceof Error ? err.message : 'Upstream error',
        fetchedAt: new Date().toISOString(),
      });
    }
  });

  // --- GDACS Official Global Disaster Alert and Coordination System ---
  app.get('/api/gdacs', async (req, res) => {
    const rawType = String(req.query.type || 'EQ;FL;TC;TS;WF;VO;DR').toUpperCase();
    const validTypes = rawType
      .split(';')
      .filter((t) => ['EQ', 'FL', 'TC', 'TS', 'WF', 'VO', 'DR'].includes(t));
    const eventList = validTypes.length > 0 ? validTypes.join(';') : 'EQ;FL;TC;TS;WF;VO;DR';
    const cacheKey = `gdacs:${eventList}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const toDate = new Date();
      const fromDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const fmt = (d: Date) => d.toISOString().slice(0, 10);
      const qs = new URLSearchParams({
        fromDate: fmt(fromDate),
        toDate: fmt(toDate),
        alertlevel: 'Green;Orange;Red',
        eventlist: eventList,
        country: '',
      });
      const url = `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?${qs.toString()}`;
      const raw = (await fetchJsonWithTimeout(url, {}, 4500)) as {
        features?: Array<{
          properties: Record<string, unknown>;
          geometry?: { type: string; coordinates: number[] };
        }>;
      };

      const events = (raw.features || []).slice(0, 80).map((f) => {
        const p = f.properties || {};
        const coords = f.geometry?.coordinates || [];
        return {
          id: `gdacs-${p.eventtype || 'EV'}-${p.eventid || Math.random().toString(36).slice(2, 7)}`,
          eventType: String(p.eventtype || ''),
          name: String(p.name || p.eventname || 'GDACS Alert'),
          description: String(p.description || ''),
          country: String(p.country || 'International'),
          alertLevel: String(p.alertlevel || 'Green'),
          severityText: String((p.severitydata as Record<string, unknown> | undefined)?.severitytext || ''),
          fromDate: String(p.fromdate || ''),
          toDate: String(p.todate || ''),
          lat: typeof coords[1] === 'number' ? coords[1] : null,
          lng: typeof coords[0] === 'number' ? coords[0] : null,
          sourceUrl: String(
            (p.url as Record<string, unknown> | undefined)?.report ||
              'https://www.gdacs.org/'
          ),
          source: 'GDACS (UN/EC)',
          official: true,
        };
      });

      const payload = {
        events,
        source: 'Global Disaster Alert and Coordination System (GDACS)',
        sourceUrl: 'https://www.gdacs.org/',
        fetchedAt: new Date().toISOString(),
        available: true,
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      const fallbackPayload = {
        events: [],
        available: false,
        source: 'GDACS (UN/EC)',
        message: 'GDACS feed is currently unavailable or timed out. Official events are not fabricated.',
        detail: err instanceof Error ? err.message : 'Upstream unavailable',
        fetchedAt: new Date().toISOString(),
      };
      setCached(cacheKey, fallbackPayload, 60 * 1000);
      res.status(200).json(fallbackPayload);
    }
  });

  // --- NASA FIRMS Active Fire API (requires optional free NASA_FIRMS_MAP_KEY) ---
  app.get('/api/firms', async (req, res) => {
    const mapKey = process.env.NASA_FIRMS_MAP_KEY?.trim();
    if (!mapKey) {
      res.json({
        configured: false,
        events: [],
        source: 'NASA FIRMS',
        sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/api/',
        message:
          'Optional NASA_FIRMS_MAP_KEY is not configured in Settings > Secrets. Add a free NASA FIRMS MAP_KEY to load VIIRS/MODIS hotspot detections alongside NASA EONET wildfire events.',
        fetchedAt: new Date().toISOString(),
      });
      return;
    }

    const days = req.query.days === '2' ? '2' : req.query.days === '7' ? '7' : '1';
    const cacheKey = `firms:${days}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(mapKey)}/VIIRS_SNPP_NRT/world/${days}`;
      const csv = await fetchTextWithTimeout(url, 12000);
      const lines = csv.trim().split(/\r?\n/);
      const headers = lines[0]?.split(',') || [];
      const latIdx = headers.indexOf('latitude');
      const lngIdx = headers.indexOf('longitude');
      const dateIdx = headers.indexOf('acq_date');
      const timeIdx = headers.indexOf('acq_time');
      const frpIdx = headers.indexOf('frp');
      const confIdx = headers.indexOf('confidence');
      const satIdx = headers.indexOf('satellite');

      const events = lines
        .slice(1, 201)
        .map((line, i) => {
          const cols = line.split(',');
          const lat = Number(cols[latIdx]);
          const lng = Number(cols[lngIdx]);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          return {
            id: `firms-${i}-${cols[dateIdx] || ''}-${cols[timeIdx] || ''}`,
            lat,
            lng,
            acqDate: cols[dateIdx] || '',
            acqTime: cols[timeIdx] || '',
            frp: Number(cols[frpIdx]) || 0,
            confidence: cols[confIdx] || 'nominal',
            satellite: cols[satIdx] || 'VIIRS',
            source: 'NASA FIRMS (VIIRS_SNPP_NRT)',
          };
        })
        .filter(Boolean);

      const payload = {
        configured: true,
        available: true,
        events,
        source: 'NASA FIRMS (VIIRS_SNPP_NRT)',
        sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/',
        fetchedAt: new Date().toISOString(),
      };
      setCached(cacheKey, payload, 10 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        configured: true,
        available: false,
        events: [],
        source: 'NASA FIRMS',
        message: 'Could not retrieve NASA FIRMS hotspots. Please verify NASA_FIRMS_MAP_KEY or retry later.',
        detail: err instanceof Error ? err.message : 'Upstream error',
        fetchedAt: new Date().toISOString(),
      });
    }
  });

  // --- Open-Meteo Free Weather & Forecast API ---
  app.get('/api/weather', async (req, res) => {
    const lat = parseFiniteNumber(req.query.lat);
    const lng = parseFiniteNumber(req.query.lng);
    if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ message: 'Valid lat (-90..90) and lng (-180..180) are required.' });
      return;
    }

    const rLat = lat.toFixed(3);
    const rLng = lng.toFixed(3);
    const cacheKey = `meteo:${rLat}:${rLng}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const qs = new URLSearchParams({
        latitude: rLat,
        longitude: rLng,
        current:
          'temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,wind_gusts_10m,surface_pressure',
        daily:
          'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max',
        timezone: 'auto',
        forecast_days: '7',
      });
      const url = `https://api.open-meteo.com/v1/forecast?${qs.toString()}`;
      const data = await fetchJsonWithTimeout(url);
      const payload = {
        data,
        source: 'Open-Meteo Weather API',
        sourceUrl: 'https://open-meteo.com/',
        fetchedAt: new Date().toISOString(),
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        message: 'Open-Meteo weather data is temporarily unavailable.',
        detail: err instanceof Error ? err.message : 'Upstream error',
      });
    }
  });

  // --- OpenStreetMap Nominatim Geocoding Proxy ---
  app.get('/api/geocode', async (req, res) => {
    const q = sanitizeText(req.query.q, 140);
    if (q.length < 2) {
      res.status(400).json({ results: [], message: 'Enter at least 2 characters to search.' });
      return;
    }
    const cacheKey = `geo:${q.toLowerCase()}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const qs = new URLSearchParams({
        q,
        format: 'jsonv2',
        limit: '8',
        addressdetails: '1',
      });
      const url = `https://nominatim.openstreetmap.org/search?${qs.toString()}`;
      const raw = (await fetchJsonWithTimeout(url)) as Array<{
        place_id: number;
        display_name: string;
        lat: string;
        lon: string;
        type?: string;
        addresstype?: string;
      }>;

      const results = (raw || []).map((item) => ({
        id: String(item.place_id),
        displayName: item.display_name,
        lat: Number(item.lat),
        lng: Number(item.lon),
        type: item.addresstype || item.type || 'place',
      }));
      const payload = {
        results,
        source: 'OpenStreetMap Nominatim',
      };
      setCached(cacheKey, payload, 30 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        results: [],
        message: 'Location search is temporarily unavailable. Please retry.',
        detail: err instanceof Error ? err.message : 'Upstream error',
      });
    }
  });

  // --- Building Damage Vision Analysis (preserved & intact) ---
  app.post('/api/analyze', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          message:
            'The AI service is not yet configured. Please ensure GEMINI_API_KEY is set in Settings > Secrets, then retry.',
          retryable: false,
        });
        return;
      }

      const rawBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
      const rawMime = sanitizeText(req.body?.mimeType, 50).toLowerCase();
      const buildingId = sanitizeText(req.body?.buildingId, 64);
      const buildingName = sanitizeText(req.body?.buildingName, 120);
      const location = sanitizeText(req.body?.location, 200);
      const disasterType = sanitizeText(req.body?.disasterType, 40);
      const observations = sanitizeText(req.body?.observations, 1200);

      if (!rawBase64) {
        res.status(400).json({
          code: 'MISSING_IMAGE',
          message: 'Please upload or capture a building photograph before running analysis.',
          retryable: false,
        });
        return;
      }

      const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
        res.status(400).json({
          code: 'UNSUPPORTED_FORMAT',
          message: 'Unsupported image format. Please upload a JPEG, PNG, or WebP photograph.',
          retryable: false,
        });
        return;
      }

      const cleanedBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const estimatedBytes = Math.floor((cleanedBase64.length * 3) / 4);
      if (estimatedBytes > MAX_IMAGE_BYTES || estimatedBytes < 64) {
        res.status(400).json({
          code: 'INVALID_IMAGE_SIZE',
          message:
            estimatedBytes > MAX_IMAGE_BYTES
              ? 'Image file exceeds the 8 MB limit. Please upload a smaller or compressed photo.'
              : 'The uploaded image file appears empty or corrupted.',
          retryable: false,
        });
        return;
      }

      if (!buildingId || !location || !ALLOWED_DISASTER_TYPES.has(disasterType)) {
        res.status(400).json({
          code: 'INVALID_INPUT',
          message: 'Building ID, location, and a valid disaster category are required.',
          retryable: false,
        });
        return;
      }

      const systemInstruction = [
        'You are SiteScan, a visual post-disaster building damage assessment assistant supporting emergency response teams and civil engineering students.',
        'Analyze ONLY what is visibly present in the provided building photograph.',
        'Evaluate these exact eight visible indicator labels in visibleIndicators: "Wall cracks", "Roof damage", "Structural deformation", "Collapsed sections", "Water damage", "Fire damage", "Exposed structural elements", "Visible debris".',
        'Classify strictly into one of: "No Visible Damage", "Minor Visible Damage", "Moderate Visible Damage", "Severe Visible Damage", "Possible Partial or Complete Collapse".',
        'Critical safety rules:',
        '- NEVER claim to identify hidden, internal, foundation, or subsurface structural damage from a photograph.',
        '- NEVER declare a building "structurally safe", "safe to enter", or "habitable" based only on a photograph.',
        '- Clearly note visibility limitations (angle, lighting, occlusion, unseen sides, interior unseen).',
        '- If the photo does not clearly depict a building or is severely obscured, set confidenceLevel to "Low", explain clearly in observations and limitations, and still recommend qualified visual verification.',
        '- Use objective, factual, non-alarmist engineering-triage language.',
      ].join('\n');

      const promptText = [
        `Building ID: ${buildingId}`,
        buildingName ? `Building Name: ${buildingName}` : null,
        `Location: ${location}`,
        `Reported Disaster Type: ${disasterType}`,
        observations ? `Field Inspector Observations: ${observations}` : null,
        'Examine the attached photograph carefully and return the structured visible damage assessment JSON.',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: [
            {
              type: 'image',
              mime_type: normalizedMime,
              data: cleanedBase64,
            },
            {
              type: 'text',
              text: promptText,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: ANALYSIS_RESPONSE_SCHEMA,
          },
          store: false,
        })
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          code: 'EMPTY_RESPONSE',
          message: 'The AI model returned an empty response. Please retry the analysis.',
          retryable: true,
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          code: 'PARSE_ERROR',
          message: 'The AI response could not be parsed cleanly. Please try running the analysis again.',
          retryable: true,
        });
        return;
      }

      res.json({
        analysis: parsed,
        modelUsed: 'Gemini Vision (SiteScan)',
        analyzedAt: new Date().toISOString(),
      });
    } catch (err) {
      const classified = classifyApiError(err);
      res.status(classified.status).json({
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
      });
    }
  });

  // --- Upgraded Multimodal, Multilingual AI Disaster Chatbot ---
  app.post('/api/assistant', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          message:
            'The AI assistant is not yet configured. Please ensure GEMINI_API_KEY is set in Settings > Secrets.',
          retryable: false,
        });
        return;
      }

      const message = sanitizeText(req.body?.message, 3000);
      const langCode = String(req.body?.language || 'en');
      const languageLabel = ALLOWED_LANGUAGES[langCode] || 'English';
      const rawAttachments = Array.isArray(req.body?.attachments)
        ? req.body.attachments.slice(0, 6)
        : [];

      if (!message && rawAttachments.length === 0) {
        res.status(400).json({
          code: 'EMPTY_MESSAGE',
          message: 'Please enter a message or attach an image, PDF, or video frame before sending.',
          retryable: false,
        });
        return;
      }

      const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];
      const contextSummary = sanitizeText(req.body?.contextSummary, 3000);

      const systemInstruction = [
        'You are SiteScan AI, an advanced disaster intelligence and emergency response assistant.',
        `Respond clearly and naturally in ${languageLabel}.`,
        'When answering questions about global disasters, earthquakes, floods, cyclones, wildfires, building damage, or emergency response, ALWAYS explain the source of your information (for example: USGS Earthquake API, NASA EONET, GDACS, Open-Meteo, NASA GIBS, NASA FIRMS, SiteScan local assessment records, or uploaded user attachment).',
        'Distinguish clearly between official agency observations, satellite imagery observations (noting they are not always real-time), weather forecasts, and AI preliminary visual screening.',
        'If analyzing uploaded images, satellite screenshots, video frames, or PDF inspection documents, cite visible details honestly and NEVER claim to detect hidden structural damage or declare a building safe to enter.',
        'If a user reports trapped or injured people, active fire, gas leak, rising floodwater trapping occupants, or imminent collapse, instruct them FIRST to contact local emergency services immediately.',
        'Keep formatting clean and concise (short paragraphs or bullet points). Avoid unnecessary markdown clutter so responses read cleanly both on screen and when read aloud via text-to-speech.',
        contextSummary ? `Live workspace and disaster data context:\n${contextSummary}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const inputSteps: Array<{
        type: 'user_input' | 'model_output';
        content: Array<
          | { type: 'text'; text: string }
          | { type: 'image'; mime_type: string; data: string }
          | { type: 'document'; mime_type: string; data: string }
        >;
      }> = [];

      for (const turn of rawHistory) {
        const text = sanitizeText(turn?.content, 2000);
        if (!text) continue;
        if (turn?.role === 'user') {
          inputSteps.push({ type: 'user_input', content: [{ type: 'text', text }] });
        } else if (turn?.role === 'assistant') {
          inputSteps.push({ type: 'model_output', content: [{ type: 'text', text }] });
        }
      }

      const currentParts: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
      > = [];

      const attachmentNotes: string[] = [];
      for (const att of rawAttachments) {
        const mime = sanitizeText(att?.mimeType, 80).toLowerCase();
        const name = sanitizeText(att?.name, 120) || 'attachment';
        const dataUrl = typeof att?.dataUrl === 'string' ? att.dataUrl : '';
        if (!dataUrl) continue;
        const cleaned = dataUrl.replace(/^data:[^;]+;base64,/, '');
        const bytes = Math.floor((cleaned.length * 3) / 4);

        const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (ALLOWED_IMAGE_MIMES.has(normalizedMime) && bytes <= MAX_IMAGE_BYTES && bytes > 32) {
          currentParts.push({
            type: 'image',
            mime_type: normalizedMime,
            data: cleaned,
          });
          attachmentNotes.push(`Attached image: ${name}`);
        } else if (ALLOWED_DOC_MIMES.has(normalizedMime) && bytes <= MAX_PDF_BYTES && bytes > 32) {
          currentParts.push({
            type: 'document',
            mime_type: 'application/pdf',
            data: cleaned,
          });
          attachmentNotes.push(`Attached PDF document: ${name}`);
        }
      }

      const userText = [
        message || 'Please inspect the attached media/document and summarize key disaster or damage observations.',
        attachmentNotes.length > 0 ? `\n(${attachmentNotes.join('; ')})` : '',
      ].join('');
      currentParts.push({ type: 'text', text: userText });

      inputSteps.push({ type: 'user_input', content: currentParts });

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: inputSteps,
          store: false,
        })
      );

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({
          code: 'EMPTY_RESPONSE',
          message: 'The assistant returned an empty reply. Please try asking again.',
          retryable: true,
        });
        return;
      }

      res.json({
        reply,
        language: langCode,
        modelUsed: 'Gemini (SiteScan Assistant)',
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      const classified = classifyApiError(err);
      res.status(classified.status).json({
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
      });
    }
  });

  // --- Satellite Comparison: Allowlisted NASA GIBS Tile Proxy ---
  const ALLOWED_GIBS_PROXY_LAYERS: Record<
    string,
    { matrix: string; ext: 'jpg' | 'png'; maxZoom: number; contentType: string }
  > = {
    VIIRS_SNPP_CorrectedReflectance_TrueColor: {
      matrix: 'GoogleMapsCompatible_Level9',
      ext: 'jpg',
      maxZoom: 9,
      contentType: 'image/jpeg',
    },
    MODIS_Terra_CorrectedReflectance_TrueColor: {
      matrix: 'GoogleMapsCompatible_Level9',
      ext: 'jpg',
      maxZoom: 9,
      contentType: 'image/jpeg',
    },
    MODIS_Terra_CorrectedReflectance_Bands721: {
      matrix: 'GoogleMapsCompatible_Level9',
      ext: 'jpg',
      maxZoom: 9,
      contentType: 'image/jpeg',
    },
    VIIRS_SNPP_Thermal_Anomalies_375m_All: {
      matrix: 'GoogleMapsCompatible_Level8',
      ext: 'png',
      maxZoom: 8,
      contentType: 'image/png',
    },
  };

  app.get('/api/satellite-tile', async (req, res) => {
    const layerId = String(req.query.layer || '');
    const date = String(req.query.date || '');
    const z = Number(req.query.z);
    const y = Number(req.query.y);
    const x = Number(req.query.x);

    const spec = ALLOWED_GIBS_PROXY_LAYERS[layerId];
    if (
      !spec ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isInteger(z) ||
      !Number.isInteger(y) ||
      !Number.isInteger(x) ||
      z < 1 ||
      z > spec.maxZoom
    ) {
      res.status(400).json({ message: 'Invalid satellite tile parameters.' });
      return;
    }
    const maxTile = Math.pow(2, z);
    if (x < 0 || x >= maxTile || y < 0 || y >= maxTile) {
      res.status(400).json({ message: 'Tile coordinates out of range.' });
      return;
    }

    const upstream = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layerId}/default/${date}/${spec.matrix}/${z}/${y}/${x}.${spec.ext}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const upstreamRes = await fetch(upstream, {
        signal: controller.signal,
        headers: { 'User-Agent': 'SiteScan-Disaster-Platform/2.0' },
      });
      if (!upstreamRes.ok) {
        res.status(404).end();
        return;
      }
      const buf = Buffer.from(await upstreamRes.arrayBuffer());
      res.setHeader('Content-Type', spec.contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    } catch {
      res.status(502).end();
    } finally {
      clearTimeout(timer);
    }
  });

  // --- Satellite Comparison: Copernicus Sentinel-2 Scene Search (Earth Search STAC, free no key) ---
  app.get('/api/sentinel-search', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const dateFrom = String(req.query.dateFrom || '');
    const dateTo = String(req.query.dateTo || '');

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -85 ||
      lat > 85 ||
      lng < -180 ||
      lng > 180 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)
    ) {
      res.status(400).json({ scenes: [], available: false, message: 'Invalid location or date range.' });
      return;
    }

    const cacheKey = `sentinel:${lat.toFixed(2)}:${lng.toFixed(2)}:${dateFrom}:${dateTo}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const pad = 0.08;
    const bbox = [
      Math.max(-180, lng - pad),
      Math.max(-85, lat - pad),
      Math.min(180, lng + pad),
      Math.min(85, lat + pad),
    ];

    const stacController = new AbortController();
    const stacTimer = setTimeout(() => stacController.abort(), 7000);
    try {
      const stacFetch = await fetch('https://earth-search.aws.element84.com/v1/search', {
        method: 'POST',
        signal: stacController.signal,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'SiteScan-DisasterIntelligence/2.0',
        },
        body: JSON.stringify({
          collections: ['sentinel-2-l2a'],
          bbox,
          datetime: `${dateFrom}T00:00:00Z/${dateTo}T23:59:59Z`,
          limit: 8,
          sortby: [{ field: 'properties.eo:cloud_cover', direction: 'asc' }],
        }),
      });
      if (!stacFetch.ok) {
        throw new Error(`STAC HTTP ${stacFetch.status}`);
      }
      const stacRes = (await stacFetch.json()) as {
        features?: Array<{
          id: string;
          bbox?: number[];
          properties?: {
            datetime?: string;
            'eo:cloud_cover'?: number;
            platform?: string;
          };
          assets?: {
            thumbnail?: { href?: string };
            rendered_preview?: { href?: string };
          };
        }>;
      };

      const scenes = (stacRes.features || []).map((f) => {
        const dt = f.properties?.datetime || '';
        const b = f.bbox;
        const thumb = f.assets?.thumbnail?.href || f.assets?.rendered_preview?.href || null;
        return {
          id: f.id,
          date: dt.slice(0, 10),
          datetime: dt,
          cloudCoverPct:
            typeof f.properties?.['eo:cloud_cover'] === 'number'
              ? Number(f.properties['eo:cloud_cover'].toFixed(1))
              : null,
          platform: f.properties?.platform || 'Sentinel-2',
          resolution: '10m (optical L2A)',
          thumbnailUrl: thumb && thumb.startsWith('https://') ? thumb : null,
          bounds:
            Array.isArray(b) && b.length >= 4
              ? { west: b[0], south: b[1], east: b[2], north: b[3] }
              : null,
          source: 'Copernicus Sentinel-2 L2A (AWS Earth Search STAC)',
        };
      });

      const payload = {
        scenes,
        available: true,
        source: 'Copernicus Sentinel-2 L2A (AWS Earth Search)',
        fetchedAt: new Date().toISOString(),
      };
      setCached(cacheKey, payload, 15 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      const payload = {
        scenes: [],
        available: false,
        source: 'Copernicus Sentinel-2 L2A (AWS Earth Search)',
        message: 'Sentinel-2 STAC catalog is currently unreachable or returned no scenes. Upload your own high-resolution pair or try NASA GIBS.',
        detail: err instanceof Error ? err.message : 'Upstream unavailable',
        fetchedAt: new Date().toISOString(),
      };
      setCached(cacheKey, payload, 60 * 1000);
      res.status(200).json(payload);
    } finally {
      clearTimeout(stacTimer);
    }
  });

  // --- Satellite Comparison: Gemini Vision Dual-Image Change Explanation ---
  const SAT_COMPARE_SCHEMA = {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: 'Concise 2-3 sentence factual summary comparing pre- and post-disaster imagery.',
      },
      visualChangesDetected: {
        type: 'array',
        items: { type: 'string' },
        description: 'Specific visible differences such as collapsed roof clusters, debris, inundation, burned areas, or landslide scars.',
      },
      environmentalVsDamageNote: {
        type: 'string',
        description: 'Explicit explanation separating potential disaster damage from lighting, season, tide, shadow, or cloud differences.',
      },
      roadAccessAndDebrisNote: {
        type: 'string',
        description: 'Visible observations regarding roads, bridges, accessibility, or debris blockage.',
      },
      uncertainOrObscuredAreas: {
        type: 'array',
        items: { type: 'string' },
        description: 'Regions masked by clouds, glare, shadow, resolution limits, or alignment uncertainty.',
      },
      recommendedInspectionActions: {
        type: 'array',
        items: { type: 'string' },
        description: 'Concrete, prioritized field verification actions for emergency teams.',
      },
      limitations: {
        type: 'array',
        items: { type: 'string' },
        description: 'Explicit caveats on satellite resolution, nadir-only view, and non-verified status.',
      },
      confidenceLevel: {
        type: 'string',
        enum: ['High', 'Medium', 'Low'],
      },
    },
    required: [
      'summary',
      'visualChangesDetected',
      'environmentalVsDamageNote',
      'roadAccessAndDebrisNote',
      'uncertainOrObscuredAreas',
      'recommendedInspectionActions',
      'limitations',
      'confidenceLevel',
    ],
  };

  app.post('/api/satellite-compare', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          message: 'GEMINI_API_KEY is not configured in Settings > Secrets. Algorithmic change detection succeeded, but AI visual explanation is unavailable.',
          retryable: false,
        });
        return;
      }

      const beforeRaw = typeof req.body?.beforeImageBase64 === 'string' ? req.body.beforeImageBase64 : '';
      const afterRaw = typeof req.body?.afterImageBase64 === 'string' ? req.body.afterImageBase64 : '';
      const heatmapRaw = typeof req.body?.heatmapBase64 === 'string' ? req.body.heatmapBase64 : '';
      const beforeMimeRaw = sanitizeText(req.body?.beforeMimeType || 'image/jpeg', 40).toLowerCase();
      const afterMimeRaw = sanitizeText(req.body?.afterMimeType || 'image/jpeg', 40).toLowerCase();
      const beforeMime = beforeMimeRaw === 'image/jpg' ? 'image/jpeg' : beforeMimeRaw;
      const afterMime = afterMimeRaw === 'image/jpg' ? 'image/jpeg' : afterMimeRaw;

      if (!beforeRaw || !afterRaw) {
        res.status(400).json({ message: 'Both before-disaster and after-disaster images are required.' });
        return;
      }
      if (!ALLOWED_IMAGE_MIMES.has(beforeMime) || !ALLOWED_IMAGE_MIMES.has(afterMime)) {
        res.status(400).json({ message: 'Unsupported image MIME type. Use JPEG, PNG, or WebP.' });
        return;
      }

      const cleanBefore = beforeRaw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const cleanAfter = afterRaw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const cleanHeatmap = heatmapRaw
        ? heatmapRaw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
        : '';

      if (
        Math.floor((cleanBefore.length * 3) / 4) > MAX_IMAGE_BYTES ||
        Math.floor((cleanAfter.length * 3) / 4) > MAX_IMAGE_BYTES
      ) {
        res.status(400).json({ message: 'Satellite images must each be under 8 MB.' });
        return;
      }

      const disasterType = sanitizeText(req.body?.disasterType, 60) || 'Natural Disaster';
      const locationName = sanitizeText(req.body?.locationName, 160) || 'Selected Area';
      const beforeDate = sanitizeText(req.body?.beforeDate, 32) || 'Unknown';
      const afterDate = sanitizeText(req.body?.afterDate, 32) || 'Unknown';
      const sourceLabel = sanitizeText(req.body?.sourceLabel, 140) || 'Satellite Imagery';
      const resolutionNote = sanitizeText(req.body?.resolutionNote, 180) || 'Unspecified';
      const cvSummary = sanitizeText(req.body?.cvSummary, 1600);
      const isDemo = Boolean(req.body?.isDemo);

      const systemInstruction = [
        'You are SiteScan Satellite Change Analyst, a geospatial post-disaster remote-sensing assistant.',
        'You are given Image 1 (BEFORE disaster), Image 2 (AFTER disaster), and optionally Image 3 (algorithmic change heatmap overlay: Red=urgent high change, Orange=substantial, Yellow=moderate, Green=minimal, Grey=cloud/missing).',
        'Examine BOTH images side by side carefully to explain visible differences.',
        'Strict scientific honesty rules:',
        '- NEVER invent building counts, casualty counts, or confirmed damage percentages.',
        '- NEVER declare any area or structure "safe" based on satellite imagery.',
        '- Explicitly separate genuine disaster indicators (collapsed roofs, debris fields, flood inundation, burn scars, landslide scars, road blockage) from normal environmental variations (shadows, season, sunlight angle, crop harvest, tide, clouds).',
        '- If spatial resolution is coarse (e.g., 250m-375m MODIS/VIIRS), explicitly warn that individual building damage cannot be identified.',
        isDemo ? '- Note in your summary or limitations that this analysis uses a DEMONSTRATION sample image pair.' : '',
      ]
        .filter(Boolean)
        .join('\n');

      const parts: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [
        { type: 'image', mime_type: beforeMime, data: cleanBefore },
        { type: 'image', mime_type: afterMime, data: cleanAfter },
      ];
      if (cleanHeatmap) {
        parts.push({ type: 'image', mime_type: 'image/png', data: cleanHeatmap });
      }
      parts.push({
        type: 'text',
        text: [
          `Location: ${locationName}`,
          `Disaster Type: ${disasterType}`,
          `Before Observation Date: ${beforeDate}`,
          `After Observation Date: ${afterDate}`,
          `Imagery Source: ${sourceLabel}`,
          `Resolution Note: ${resolutionNote}`,
          cvSummary ? `Algorithmic CV Metrics:\n${cvSummary}` : '',
          'Compare Image 1 (before) and Image 2 (after) carefully and return the structured JSON assessment.',
        ]
          .filter(Boolean)
          .join('\n'),
      });

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: parts,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: SAT_COMPARE_SCHEMA,
          },
          store: false,
        })
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ message: 'AI returned an empty satellite comparison response.', retryable: true });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        explanation: parsed,
        modelUsed: 'Gemini Vision (SiteScan Change Analysis)',
        analyzedAt: new Date().toISOString(),
      });
    } catch (err) {
      const classified = classifyApiError(err);
      res.status(classified.status).json({
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
      });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SiteScan server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start SiteScan server:', err);
  process.exit(1);
});
