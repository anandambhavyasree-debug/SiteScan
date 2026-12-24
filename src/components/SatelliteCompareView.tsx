import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Layers,
  Loader2,
  MapPin,
  Move,
  Satellite,
  Search,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import demoQuakeBefore from '../assets/images/demo_sat_quake_before_1798026819226.jpg';
import demoQuakeAfter from '../assets/images/demo_sat_quake_after_1798026841274.jpg';
import demoFloodBefore from '../assets/images/demo_sat_flood_before_1798026823390.jpg';
import demoFloodAfter from '../assets/images/demo_sat_flood_after_1798026840308.jpg';
import type {
  AppSettings,
  DetectedChangeRegion,
  GeoBoundingBox,
  GeocodeResult,
  MapImageOverlayItem,
  MapRectangleItem,
  SatelliteAiExplanation,
  SatelliteComparisonRecord,
  SatelliteImageMeta,
  SatellitePriorityInputs,
  SatDisasterType,
  SentinelSceneResult,
} from '../types';
import { GIBS_LAYERS, getDaysAgoIsoDate } from '../utils/disasters';
import {
  DAMAGE_ZONE_COLORS,
  DAMAGE_ZONE_LABELS,
  SAT_DISASTER_TYPES,
  analyzeImagePairPixels,
  buildWorldviewUrl,
  computeBoundingBoxAreaKm2,
  computeBoundingBoxFromCenter,
  fetchGibsCompositeImage,
  rasterizePairToRgba,
  renderHeatmapDataUrl,
} from '../utils/satelliteChange';
import { downloadSatelliteComparisonPdf } from '../utils/satellitePdfReport';
import { validateImageFile } from '../utils/validation';
import { LeafletMap } from './LeafletMap';
import { ConfirmModal } from './ConfirmModal';

interface SatelliteCompareViewProps {
  comparisons: SatelliteComparisonRecord[];
  settings: AppSettings;
  onSaveComparison: (record: SatelliteComparisonRecord) => Promise<void>;
  onDeleteComparison: (id: string) => Promise<void>;
  onOpenOnGlobalMap: (record: SatelliteComparisonRecord) => void;
}

type CompareMode = 'slider' | 'side-by-side' | 'opacity' | 'heatmap';
type AcquisitionSource = 'nasa-gibs' | 'sentinel-2' | 'user-upload';

const DEMO_SAMPLES = {
  quake: {
    id: 'demo-quake',
    label: 'Urban Earthquake (DEMO)',
    locationName: 'Coastal District Grid — Demo Site A',
    disasterType: 'Earthquake' as SatDisasterType,
    centerLat: 36.605,
    centerLng: -121.895,
    radiusKm: 1.4,
    beforeDate: '2026-08-12',
    afterDate: '2026-08-19',
    beforeUrl: demoQuakeBefore,
    afterUrl: demoQuakeAfter,
    resolution: '0.5m synthetic sample (DEMO)',
    resolutionMeters: 0.5,
  },
  flood: {
    id: 'demo-flood',
    label: 'River Valley Flood (DEMO)',
    locationName: 'Greenbelt River Valley — Demo Site B',
    disasterType: 'Flood' as SatDisasterType,
    centerLat: 16.512,
    centerLng: 80.625,
    radiusKm: 2.2,
    beforeDate: '2026-09-02',
    afterDate: '2026-09-10',
    beforeUrl: demoFloodBefore,
    afterUrl: demoFloodAfter,
    resolution: '1.0m synthetic sample (DEMO)',
    resolutionMeters: 1.0,
  },
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function imageUrlToDataUrl(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 512;
      canvas.height = img.naturalHeight || 512;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable.'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => reject(new Error('Could not read demonstration image.'));
    img.src = url;
  });
}

function priorityBadgeStyle(priority: string): string {
  if (priority === 'CRITICAL') return 'bg-[#FDF2F2] text-[#B42323] border-[#F8CACA]';
  if (priority === 'HIGH') return 'bg-[#FFF5E9] text-[#B85E0A] border-[#FAD7AE]';
  if (priority === 'MEDIUM') return 'bg-[#FEFCE8] text-[#A16207] border-[#FEF08A]';
  if (priority === 'LOW') return 'bg-[#EDF8F3] text-[#1D7A52] border-[#BBE5D2]';
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

export function SatelliteCompareView({
  comparisons,
  settings,
  onSaveComparison,
  onDeleteComparison,
  onOpenOnGlobalMap,
}: SatelliteCompareViewProps) {
  // Location & AOI state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locationName, setLocationName] = useState('Coastal District Grid — Demo Site A');
  const [centerLat, setCenterLat] = useState(36.605);
  const [centerLng, setCenterLng] = useState(-121.895);
  const [radiusKm, setRadiusKm] = useState(25);
  const [disasterType, setDisasterType] = useState<SatDisasterType>('Earthquake');
  const [sourceMode, setSourceMode] = useState<AcquisitionSource>('nasa-gibs');
  const [gibsLayerId, setGibsLayerId] = useState(GIBS_LAYERS[0].id);
  const [beforeDate, setBeforeDate] = useState(getDaysAgoIsoDate(21));
  const [afterDate, setAfterDate] = useState(getDaysAgoIsoDate(2));
  const [areaFocus, setAreaFocus] = useState<{ lat: number; lng: number; zoom?: number; key: number } | null>(null);

  // Imagery state
  const [beforeMeta, setBeforeMeta] = useState<SatelliteImageMeta | null>(null);
  const [afterMeta, setAfterMeta] = useState<SatelliteImageMeta | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [fetchStatus, setFetchStatus] = useState('');
  const [fetching, setFetching] = useState(false);
  const [sentinelScenes, setSentinelScenes] = useState<SentinelSceneResult[]>([]);
  const [sentinelNote, setSentinelNote] = useState('');

  // Comparison viewer controls
  const [compareMode, setCompareMode] = useState<CompareMode>('slider');
  const [sliderPos, setSliderPos] = useState(50);
  const [overlayOpacity, setOverlayOpacity] = useState(0.55);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [autoAlign, setAutoAlign] = useState(true);
  const [manualOffsetX, setManualOffsetX] = useState(0);
  const [manualOffsetY, setManualOffsetY] = useState(0);
  const draggingPanRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  // Priority context inputs
  const [priorityCtx, setPriorityCtx] = useState<SatellitePriorityInputs>({
    disasterSeverity: 'Severe',
    populationExposure: 'Moderate',
    buildingDensity: 'Moderate',
    reportedTrappedOrCasualties: false,
    roadAccessibility: 'Unknown',
    officialReportsPresent: false,
  });

  // Detection & active report state
  const [analyzing, setAnalyzing] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [analysisError, setAnalysisError] = useState('');
  const [activeRecord, setActiveRecord] = useState<SatelliteComparisonRecord | null>(
    comparisons[0] ?? null
  );
  const [heatmapFocus, setHeatmapFocus] = useState<{ bounds: [[number, number], [number, number]]; key: number } | null>(null);
  const [showBeforeOnMap, setShowBeforeOnMap] = useState(false);
  const [showAfterOnMap, setShowAfterOnMap] = useState(true);
  const [showHeatmapOnMap, setShowHeatmapOnMap] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<SatelliteComparisonRecord | null>(null);

  const bounds = useMemo<GeoBoundingBox>(
    () => computeBoundingBoxFromCenter(centerLat, centerLng, radiusKm),
    [centerLat, centerLng, radiusKm]
  );
  const boundsAreaKm2 = useMemo(() => computeBoundingBoxAreaKm2(bounds), [bounds]);

  const handleGeocode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(searchQuery.trim())}`);
      const json = await res.json();
      setSearchResults(json.results || []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const selectPlace = (place: GeocodeResult) => {
    setLocationName(place.displayName.split(',').slice(0, 3).join(', '));
    setCenterLat(Number(place.lat.toFixed(5)));
    setCenterLng(Number(place.lng.toFixed(5)));
    setAreaFocus({ lat: place.lat, lng: place.lng, zoom: 9, key: Date.now() });
    setSearchResults([]);
  };

  const loadDemoSample = async (key: 'quake' | 'flood') => {
    const s = DEMO_SAMPLES[key];
    setFetchStatus('Loading aligned demonstration sample images...');
    setAnalysisError('');
    try {
      const [bData, aData] = await Promise.all([
        imageUrlToDataUrl(s.beforeUrl),
        imageUrlToDataUrl(s.afterUrl),
      ]);
      setLocationName(s.locationName);
      setCenterLat(s.centerLat);
      setCenterLng(s.centerLng);
      setRadiusKm(s.radiusKm);
      setDisasterType(s.disasterType);
      setBeforeDate(s.beforeDate);
      setAfterDate(s.afterDate);
      setIsDemoMode(true);
      setBeforeMeta({
        dataUrl: bData,
        sourceId: 'demo-sample',
        sourceLabel: 'SiteScan Demonstration Pair (Synthetic Aligned)',
        observationDate: s.beforeDate,
        spatialResolution: s.resolution,
        spatialResolutionMeters: s.resolutionMeters,
        cloudCoverPct: 0,
        availability: 'Demo Sample',
        note: 'DEMONSTRATION ONLY — not real historical satellite telemetry.',
      });
      setAfterMeta({
        dataUrl: aData,
        sourceId: 'demo-sample',
        sourceLabel: 'SiteScan Demonstration Pair (Synthetic Aligned)',
        observationDate: s.afterDate,
        spatialResolution: s.resolution,
        spatialResolutionMeters: s.resolutionMeters,
        cloudCoverPct: 0,
        availability: 'Demo Sample',
        note: 'DEMONSTRATION ONLY — not real historical satellite telemetry.',
      });
      setAreaFocus({ lat: s.centerLat, lng: s.centerLng, zoom: 13, key: Date.now() });
      setZoomLevel(1);
      setPanX(0);
      setPanY(0);
      setActiveRecord(null);
      setFetchStatus(`Loaded "${s.label}". Click "Run AI Change Detection" to analyze.`);
    } catch (err) {
      setFetchStatus(err instanceof Error ? err.message : 'Unable to load demo sample.');
    }
  };

  const handleFetchGibs = async () => {
    setFetching(true);
    setFetchStatus('Fetching NASA GIBS WMTS tiles for pre- and post-disaster dates...');
    setAnalysisError('');
    setIsDemoMode(false);
    const layer = GIBS_LAYERS.find((l) => l.id === gibsLayerId) || GIBS_LAYERS[0];
    const z = radiusKm <= 20 ? 8 : radiusKm <= 60 ? 7 : 6;
    try {
      const [beforeRes, afterRes] = await Promise.all([
        fetchGibsCompositeImage(layer.id, beforeDate, bounds, Math.min(z, layer.maxZoom)),
        fetchGibsCompositeImage(layer.id, afterDate, bounds, Math.min(z, layer.maxZoom)),
      ]);

      const bAvail =
        beforeRes.missingTiles === beforeRes.totalTiles || beforeRes.blankPct > 90
          ? 'Partial'
          : 'Available';
      const aAvail =
        afterRes.missingTiles === afterRes.totalTiles || afterRes.blankPct > 90
          ? 'Partial'
          : 'Available';

      setBeforeMeta({
        dataUrl: beforeRes.dataUrl,
        sourceId: 'nasa-gibs',
        sourceLabel: layer.source,
        observationDate: beforeDate,
        spatialResolution: `${layer.resolution} (NASA GIBS)`,
        spatialResolutionMeters: layer.id.includes('MODIS') ? 250 : 375,
        cloudCoverPct: null,
        availability: bAvail,
        note:
          beforeRes.missingTiles > 0
            ? `${beforeRes.missingTiles}/${beforeRes.totalTiles} tiles unavailable for this date.`
            : 'Regional optical resolution (~250–375m) is NOT sufficient for individual building roof damage.',
      });
      setAfterMeta({
        dataUrl: afterRes.dataUrl,
        sourceId: 'nasa-gibs',
        sourceLabel: layer.source,
        observationDate: afterDate,
        spatialResolution: `${layer.resolution} (NASA GIBS)`,
        spatialResolutionMeters: layer.id.includes('MODIS') ? 250 : 375,
        cloudCoverPct: null,
        availability: aAvail,
        note:
          afterRes.missingTiles > 0
            ? `${afterRes.missingTiles}/${afterRes.totalTiles} tiles unavailable for this date.`
            : 'Regional optical resolution (~250–375m) is NOT sufficient for individual building roof damage.',
      });

      if (beforeRes.missingTiles === beforeRes.totalTiles && afterRes.missingTiles === afterRes.totalTiles) {
        setFetchStatus(
          'No NASA GIBS tiles were returned for those dates. Try earlier dates, open NASA Worldview, or upload your own high-resolution images.'
        );
      } else {
        setFetchStatus(
          `Retrieved real NASA GIBS ${layer.label} imagery (${beforeDate} vs ${afterDate}). Note: ~250–375m resolution shows regional change only.`
        );
      }
      setActiveRecord(null);
    } catch (err) {
      setFetchStatus(
        err instanceof Error
          ? `Satellite fetch failed: ${err.message}`
          : 'Could not retrieve NASA GIBS imagery. Upload your own images as fallback.'
      );
    } finally {
      setFetching(false);
    }
  };

  const handleSearchSentinel = async () => {
    setFetching(true);
    setSentinelNote('');
    setFetchStatus('Searching Copernicus Sentinel-2 L2A STAC catalog...');
    try {
      const res = await fetch(
        `/api/sentinel-search?lat=${centerLat}&lng=${centerLng}&dateFrom=${beforeDate}&dateTo=${afterDate}`
      );
      const json = await res.json();
      setSentinelScenes(json.scenes || []);
      if (json.available === false) {
        setSentinelNote(json.message || 'Sentinel-2 catalog currently unavailable.');
        setFetchStatus('Sentinel-2 catalog unavailable right now.');
      } else if (!json.scenes?.length) {
        setSentinelNote('No Sentinel-2 L2A scenes found for this location and date range. Try widening the dates.');
        setFetchStatus('No Sentinel-2 scenes matched that window.');
      } else {
        setFetchStatus(`Found ${json.scenes.length} real Sentinel-2 L2A scenes (10m optical). Inspect cloud cover below or upload GeoTIFF/JPEG exports.`);
      }
    } catch {
      setSentinelNote('Network error searching Sentinel-2 catalog.');
      setFetchStatus('Sentinel-2 search failed.');
    } finally {
      setFetching(false);
    }
  };

  const handleFileUpload = async (side: 'before' | 'after', file: File | null) => {
    if (!file) return;
    const check = validateImageFile(file);
    if (!check.valid) {
      setAnalysisError(check.error || 'Unsupported file.');
      return;
    }
    setAnalysisError('');
    setIsDemoMode(false);
    const dataUrl = await readFileAsDataUrl(file);
    const meta: SatelliteImageMeta = {
      dataUrl,
      sourceId: 'user-upload',
      sourceLabel: `Uploaded Imagery (${file.name})`,
      observationDate: side === 'before' ? beforeDate : afterDate,
      spatialResolution: 'User-provided (verify sensor GSD)',
      spatialResolutionMeters: 5,
      cloudCoverPct: null,
      availability: 'Available',
      note: 'Ensure both uploaded images cover the exact same geographic area.',
    };
    if (side === 'before') setBeforeMeta(meta);
    else setAfterMeta(meta);
    setActiveRecord(null);
  };

  const handleRunAnalysis = async () => {
    if (!beforeMeta || !afterMeta) {
      setAnalysisError('Please load or upload both a before-disaster and an after-disaster image first.');
      return;
    }
    setAnalyzing(true);
    setAnalysisError('');
    try {
      setProgressStage('1/4 Aligning imagery & normalizing radiometric exposure...');
      const raster = await rasterizePairToRgba(beforeMeta.dataUrl, afterMeta.dataUrl, 240);

      setProgressStage('2/4 Running spectral & edge-gradient change detection...');
      const cv = analyzeImagePairPixels({
        beforeRgba: raster.beforeRgba,
        afterRgba: raster.afterRgba,
        width: raster.width,
        height: raster.height,
        disasterType,
        bounds,
        spatialResolutionMeters: beforeMeta.spatialResolutionMeters,
        autoAlign,
        manualOffsetX,
        manualOffsetY,
        gridSize: 10,
        priorityContext: priorityCtx,
      });

      const heatmapDataUrl = renderHeatmapDataUrl(
        cv.gridSeverities,
        cv.gridRows,
        cv.gridCols,
        480,
        480
      );

      setProgressStage('3/4 Generating Gemini Vision comparison explanation...');
      const cvSummary = [
        `Disaster type: ${disasterType}`,
        `Total area analyzed: ${cv.metrics.totalAreaKm2 ?? 'N/A'} km²`,
        `Estimated changed area: ${cv.metrics.changedAreaKm2 ?? 'N/A'} km²`,
        `Heatmap zones: RED=${cv.metrics.redZones}, ORANGE=${cv.metrics.orangeZones}, YELLOW=${cv.metrics.yellowZones}, GREEN=${cv.metrics.greenZones}, GREY=${cv.metrics.greyZones}`,
        `Cloud/no-data masked: ${cv.metrics.cloudMaskedPct}%`,
        `Alignment shift applied: (${cv.metrics.alignmentShiftX}px, ${cv.metrics.alignmentShiftY}px), score ${(cv.metrics.alignmentScore * 100).toFixed(0)}%`,
        `Brightness shift: ${cv.metrics.meanBrightnessShift}`,
      ].join('\n');

      let aiExplanation: SatelliteAiExplanation | null = null;
      let modelLabel = 'SiteScan Algorithmic CV Engine';

      try {
        const aiRes = await fetch('/api/satellite-compare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            beforeImageBase64: beforeMeta.dataUrl,
            afterImageBase64: afterMeta.dataUrl,
            heatmapBase64: heatmapDataUrl,
            beforeMimeType: beforeMeta.dataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
            afterMimeType: afterMeta.dataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
            disasterType,
            locationName,
            beforeDate: beforeMeta.observationDate,
            afterDate: afterMeta.observationDate,
            sourceLabel: beforeMeta.sourceLabel,
            resolutionNote: `${beforeMeta.spatialResolution} — ${cv.metrics.measurementNote}`,
            cvSummary,
            isDemo: isDemoMode,
          }),
        });
        if (aiRes.ok) {
          const json = await aiRes.json();
          aiExplanation = json.explanation || null;
          modelLabel = json.modelUsed || modelLabel;
        } else {
          const errJson = await aiRes.json().catch(() => null);
          setAnalysisError(
            errJson?.message ||
              'Algorithmic change detection completed, but Gemini Vision explanation could not be generated.'
          );
        }
      } catch {
        setAnalysisError(
          'Algorithmic change detection completed, but network call to Gemini Vision failed.'
        );
      }

      setProgressStage('4/4 Prioritizing regions & saving comparison report...');
      const reportId = `SAT-${Date.now().toString().slice(-6)}`;
      const record: SatelliteComparisonRecord = {
        id: crypto.randomUUID(),
        reportId,
        isDemo: isDemoMode,
        locationName,
        disasterType,
        bounds,
        centerLat,
        centerLng,
        beforeImage: beforeMeta,
        afterImage: afterMeta,
        heatmapDataUrl,
        gridRows: cv.gridRows,
        gridCols: cv.gridCols,
        gridSeverities: cv.gridSeverities,
        metrics: cv.metrics,
        regions: cv.regions,
        priorityContext: priorityCtx,
        aiExplanation,
        modelLabel,
        createdAt: new Date().toISOString(),
      };

      setActiveRecord(record);
      setHeatmapFocus({
        bounds: [
          [bounds.south, bounds.west],
          [bounds.north, bounds.east],
        ],
        key: Date.now(),
      });
      await onSaveComparison(record);
      setProgressStage('');
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Satellite comparison failed.');
      setProgressStage('');
    } finally {
      setAnalyzing(false);
    }
  };

  // Map overlays for Active Result
  const mapOverlays = useMemo<MapImageOverlayItem[]>(() => {
    if (!activeRecord) return [];
    const b: [[number, number], [number, number]] = [
      [activeRecord.bounds.south, activeRecord.bounds.west],
      [activeRecord.bounds.north, activeRecord.bounds.east],
    ];
    const items: MapImageOverlayItem[] = [];
    if (showBeforeOnMap) {
      items.push({ id: 'ov-before', bounds: b, url: activeRecord.beforeImage.dataUrl, opacity: 0.92 });
    }
    if (showAfterOnMap) {
      items.push({ id: 'ov-after', bounds: b, url: activeRecord.afterImage.dataUrl, opacity: 0.92 });
    }
    if (showHeatmapOnMap && activeRecord.heatmapDataUrl) {
      items.push({ id: 'ov-heat', bounds: b, url: activeRecord.heatmapDataUrl, opacity: 0.72 });
    }
    return items;
  }, [activeRecord, showBeforeOnMap, showAfterOnMap, showHeatmapOnMap]);

  const mapRectangles = useMemo<MapRectangleItem[]>(() => {
    if (!activeRecord) return [];
    return activeRecord.regions.map((r) => ({
      id: r.id,
      bounds: [
        [r.bounds.south, r.bounds.west],
        [r.bounds.north, r.bounds.east],
      ],
      color: DAMAGE_ZONE_COLORS[r.severity],
      fillOpacity: r.severity === 'RED' ? 0.14 : 0.06,
      weight: r.severity === 'RED' ? 2 : 1,
      category: `${r.priority} · ${r.severity} ZONE`,
      popupTitle: r.label,
      popupMeta: r.areaKm2 != null ? `Est. cell area: ${r.areaKm2} km²` : 'Regional visual cell',
      popupBody: `${r.changeIndicators[0] || ''} — ${r.recommendedAction}`,
    }));
  }, [activeRecord]);

  const zoomToRegion = (region: DetectedChangeRegion) => {
    setHeatmapFocus({
      bounds: [
        [region.bounds.south, region.bounds.west],
        [region.bounds.north, region.bounds.east],
      ],
      key: Date.now(),
    });
  };

  return (
    <div className="space-y-6">
      {/* Intro & Quick Demo Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex items-start gap-2 text-xs font-semibold uppercase tracking-wide text-[#F28C28]">
            <Satellite className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>AI Satellite Before & After Disaster Damage Detection</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-[#142B45]">
            Compare Pre- and Post-Disaster Imagery
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Acquire real NASA GIBS tiles, search Copernicus Sentinel-2 L2A scenes, or upload aligned high-resolution imagery. SiteScan runs pixel registration, cloud masking, spectral change detection, and Gemini Vision comparison to prioritize field inspection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadDemoSample('quake')}
            className="rounded-lg border border-slate-200 bg-[#F4F7FA] px-3 py-2 text-xs font-semibold text-[#142B45] hover:bg-slate-200/80 whitespace-nowrap"
          >
            Load Earthquake Demo
          </button>
          <button
            type="button"
            onClick={() => loadDemoSample('flood')}
            className="rounded-lg border border-slate-200 bg-[#F4F7FA] px-3 py-2 text-xs font-semibold text-[#142B45] hover:bg-slate-200/80 whitespace-nowrap"
          >
            Load Flood Demo
          </button>
          <a
            href={buildWorldviewUrl(centerLat, centerLng, afterDate)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-[#142B45] hover:bg-slate-50 whitespace-nowrap"
          >
            <span>NASA Worldview</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>

      {/* Step 1: Location, Dates & Imagery Acquisition */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 lg:col-span-7">
          <h3 className="text-sm font-semibold text-[#142B45]">
            1. Area of Interest, Disaster Type & Satellite Source
          </h3>

          <form onSubmit={handleGeocode} className="relative flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search country, state, city, or region..."
                aria-label="Search area of interest"
                className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs text-[#142B45]"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="rounded-lg bg-[#142B45] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E]"
            >
              {searching ? 'Searching...' : 'Find'}
            </button>
            {searchResults.length > 0 && (
              <ul className="absolute left-0 right-0 top-10 z-20 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {searchResults.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => selectPlace(r)}
                      className="w-full border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-[#F4F7FA]"
                    >
                      <span className="font-semibold text-[#142B45]">{r.displayName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Disaster Type</span>
              <select
                value={disasterType}
                onChange={(e) => setDisasterType(e.target.value as SatDisasterType)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[#142B45]"
              >
                {SAT_DISASTER_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Pre-Disaster Date</span>
              <input
                type="date"
                value={beforeDate}
                onChange={(e) => setBeforeDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[#142B45]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Post-Disaster Date</span>
              <input
                type="date"
                value={afterDate}
                onChange={(e) => setAfterDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[#142B45]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Center Lat</span>
              <input
                type="number"
                step="0.001"
                value={centerLat}
                onChange={(e) => setCenterLat(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-[#142B45]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Center Lng</span>
              <input
                type="number"
                step="0.001"
                value={centerLng}
                onChange={(e) => setCenterLng(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-[#142B45]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Area Radius ({radiusKm} km)</span>
              <select
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[#142B45]"
              >
                <option value={1.5}>1.5 km (Neighborhood)</option>
                <option value={5}>5 km (District)</option>
                <option value={15}>15 km (City)</option>
                <option value={25}>25 km (Metro / Basin)</option>
                <option value={60}>60 km (Regional)</option>
              </select>
            </label>
          </div>

          {/* Imagery Source Tabs */}
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap gap-1 rounded-lg bg-[#F4F7FA] p-1 w-fit">
              {([
                ['nasa-gibs', 'NASA GIBS (Free)'],
                ['sentinel-2', 'Sentinel-2 Search'],
                ['user-upload', 'Upload High-Res Pair'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSourceMode(id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                    sourceMode === id
                      ? 'bg-white text-[#142B45] shadow-sm'
                      : 'text-slate-600 hover:text-[#142B45]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {sourceMode === 'nasa-gibs' && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={gibsLayerId}
                  onChange={(e) => setGibsLayerId(e.target.value)}
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#142B45]"
                >
                  {GIBS_LAYERS.filter((l) => l.id !== 'IMERG_Precipitation_Rate').map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label} ({l.resolution})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={fetching}
                  onClick={handleFetchGibs}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F28C28] px-4 py-2 text-xs font-semibold text-[#142B45] hover:bg-[#D9791C] disabled:opacity-60"
                >
                  {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Satellite className="h-3.5 w-3.5" />}
                  <span>Fetch NASA GIBS Pair</span>
                </button>
              </div>
            )}

            {sourceMode === 'sentinel-2' && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={fetching}
                  onClick={handleSearchSentinel}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#142B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E] disabled:opacity-60"
                >
                  {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                  <span>Query Copernicus Sentinel-2 L2A Scenes</span>
                </button>
                {sentinelNote && <p className="text-xs text-slate-600">{sentinelNote}</p>}
                {sentinelScenes.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-48 overflow-y-auto pr-1">
                    {sentinelScenes.map((sc) => (
                      <div key={sc.id} className="rounded-lg border border-slate-200 bg-[#F4F7FA]/60 p-2.5 text-[11px]">
                        <p className="font-semibold text-[#142B45] truncate">{sc.date} · {sc.platform}</p>
                        <p className="text-slate-600">
                          {sc.resolution} · Cloud: {sc.cloudCoverPct != null ? `${sc.cloudCoverPct}%` : 'N/A'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {sourceMode === 'user-upload' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-[#F4F7FA]/70 px-3 py-4 text-center text-xs hover:border-[#142B45]">
                  <Upload className="h-4 w-4 text-slate-500" />
                  <span className="mt-1 font-semibold text-[#142B45]">Upload Before Image</span>
                  <span className="text-[11px] text-slate-500">JPG, PNG, WEBP (aligned area)</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handleFileUpload('before', e.target.files?.[0] || null)}
                  />
                </label>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-[#F4F7FA]/70 px-3 py-4 text-center text-xs hover:border-[#142B45]">
                  <Upload className="h-4 w-4 text-slate-500" />
                  <span className="mt-1 font-semibold text-[#142B45]">Upload After Image</span>
                  <span className="text-[11px] text-slate-500">JPG, PNG, WEBP (aligned area)</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handleFileUpload('after', e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            )}

            {fetchStatus && (
              <p className="rounded-lg bg-[#F4F7FA] px-3 py-2 text-xs text-slate-700">{fetchStatus}</p>
            )}
          </div>
        </div>

        {/* Clickable AOI Map Selector */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-[#142B45]">
              <MapPin className="h-3.5 w-3.5 text-[#F28C28]" />
              Click Map to Set Area ({boundsAreaKm2} km²)
            </span>
            <span className="font-mono text-slate-500">
              {centerLat.toFixed(3)}, {centerLng.toFixed(3)}
            </span>
          </div>
          <LeafletMap
            center={[centerLat, centerLng]}
            zoom={7}
            baseStyle="satellite"
            focusTarget={areaFocus}
            onMapClick={(lat, lng) => {
              setCenterLat(Number(lat.toFixed(5)));
              setCenterLng(Number(lng.toFixed(5)));
              setLocationName(`Selected Area (${lat.toFixed(3)}, ${lng.toFixed(3)})`);
            }}
            rectangles={[
              {
                id: 'aoi-box',
                bounds: [
                  [bounds.south, bounds.west],
                  [bounds.north, bounds.east],
                ],
                color: '#F28C28',
                fillOpacity: 0.12,
                weight: 2,
                category: 'Selected AOI',
                popupTitle: locationName,
                popupMeta: `Approx. ${boundsAreaKm2} km²`,
              },
            ]}
            className="h-[260px] w-full rounded-lg"
          />
          <p className="text-[11px] text-slate-500">
            NASA GIBS offers free daily global reflectance (~250–375m) for regional floods, smoke, and burn scars. For individual building roof damage, upload high-resolution authorized aerial/satellite exports.
          </p>
        </div>
      </section>

      {/* Step 2: Interactive Comparison Viewer & Analysis Controls */}
      {beforeMeta && afterMeta && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#142B45]">
                  2. Before & After Comparison Viewer
                </h3>
                {isDemoMode && (
                  <span className="rounded bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E]">
                    DEMONSTRATION SAMPLE
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Before: {beforeMeta.observationDate} ({beforeMeta.availability}) · After: {afterMeta.observationDate} ({afterMeta.availability}) · Resolution: {beforeMeta.spatialResolution}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F4F7FA] p-1">
              {([
                ['slider', 'Slider'],
                ['side-by-side', 'Side-by-Side'],
                ['opacity', 'Opacity'],
                ['heatmap', 'Heatmap'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCompareMode(id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                    compareMode === id
                      ? 'bg-white text-[#142B45] shadow-sm'
                      : 'text-slate-600 hover:text-[#142B45]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Zoom, Pan & Alignment toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#F4F7FA] px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                aria-label="Zoom out comparison"
                className="rounded border border-slate-200 bg-white p-1.5 text-[#142B45] hover:bg-slate-50"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono text-slate-600 w-10 text-center">{zoomLevel.toFixed(1)}×</span>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
                aria-label="Zoom in comparison"
                className="rounded border border-slate-200 bg-white p-1.5 text-[#142B45] hover:bg-slate-50"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => { setZoomLevel(1); setPanX(0); setPanY(0); }}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#142B45]"
              >
                Reset View
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <input
                  type="checkbox"
                  checked={autoAlign}
                  onChange={(e) => setAutoAlign(e.target.checked)}
                  className="accent-[#142B45]"
                />
                <span>Auto-Align Pixels</span>
              </label>
              <label className="inline-flex items-center gap-1 text-slate-600">
                <Move className="h-3 w-3" />
                <span>X:</span>
                <input
                  type="number"
                  min={-12}
                  max={12}
                  value={manualOffsetX}
                  onChange={(e) => setManualOffsetX(Number(e.target.value) || 0)}
                  className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[11px]"
                />
                <span>Y:</span>
                <input
                  type="number"
                  min={-12}
                  max={12}
                  value={manualOffsetY}
                  onChange={(e) => setManualOffsetY(Number(e.target.value) || 0)}
                  className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[11px]"
                />
              </label>
            </div>
          </div>

          {/* Interactive Comparison Stage */}
          {compareMode === 'side-by-side' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
                <div className="bg-[#142B45] px-3 py-1.5 text-[11px] font-semibold text-white">
                  BEFORE · {beforeMeta.observationDate}
                </div>
                <img
                  src={beforeMeta.dataUrl}
                  alt="Before disaster satellite view"
                  className="h-[340px] w-full object-contain transition-transform"
                  style={{ transform: `scale(${zoomLevel}) translate(${panX}px, ${panY}px)` }}
                />
              </div>
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
                <div className="bg-[#D64545] px-3 py-1.5 text-[11px] font-semibold text-white">
                  AFTER · {afterMeta.observationDate}
                </div>
                <img
                  src={afterMeta.dataUrl}
                  alt="After disaster satellite view"
                  className="h-[340px] w-full object-contain transition-transform"
                  style={{ transform: `scale(${zoomLevel}) translate(${panX}px, ${panY}px)` }}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div
                className="relative mx-auto h-[420px] max-w-[780px] overflow-hidden rounded-lg border border-slate-200 bg-slate-950 select-none"
                onMouseDown={(e) => {
                  if (zoomLevel <= 1) return;
                  draggingPanRef.current = { startX: e.clientX, startY: e.clientY, origX: panX, origY: panY };
                }}
                onMouseMove={(e) => {
                  if (!draggingPanRef.current) return;
                  const dx = (e.clientX - draggingPanRef.current.startX) / zoomLevel;
                  const dy = (e.clientY - draggingPanRef.current.startY) / zoomLevel;
                  setPanX(Math.round(draggingPanRef.current.origX + dx));
                  setPanY(Math.round(draggingPanRef.current.origY + dy));
                }}
                onMouseUp={() => { draggingPanRef.current = null; }}
                onMouseLeave={() => { draggingPanRef.current = null; }}
              >
                <div
                  className="relative h-full w-full"
                  style={{ transform: `scale(${zoomLevel}) translate(${panX}px, ${panY}px)` }}
                >
                  <img
                    src={beforeMeta.dataUrl}
                    alt="Before disaster"
                    className="absolute inset-0 h-full w-full object-contain"
                  />

                  {compareMode === 'slider' && (
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 0 0 ${sliderPos}%)` }}
                    >
                      <img
                        src={afterMeta.dataUrl}
                        alt="After disaster"
                        className="absolute inset-0 h-full w-full object-contain"
                      />
                    </div>
                  )}

                  {compareMode === 'opacity' && (
                    <img
                      src={afterMeta.dataUrl}
                      alt="After disaster overlay"
                      className="absolute inset-0 h-full w-full object-contain"
                      style={{ opacity: overlayOpacity }}
                    />
                  )}

                  {compareMode === 'heatmap' && (
                    <>
                      <img
                        src={afterMeta.dataUrl}
                        alt="After disaster base"
                        className="absolute inset-0 h-full w-full object-contain"
                      />
                      {activeRecord?.heatmapDataUrl ? (
                        <img
                          src={activeRecord.heatmapDataUrl}
                          alt="Damage intensity heatmap overlay"
                          className="absolute inset-0 h-full w-full object-contain"
                          style={{ opacity: overlayOpacity }}
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 text-xs text-white">
                          Run AI Change Detection to generate the heatmap overlay
                        </div>
                      )}
                    </>
                  )}
                </div>

                {compareMode === 'slider' && (
                  <div
                    className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-[#F28C28]"
                    style={{ left: `${sliderPos}%` }}
                  />
                )}

                <span className="pointer-events-none absolute left-3 top-3 rounded bg-[#142B45]/90 px-2 py-1 text-[11px] font-semibold text-white">
                  BEFORE · {beforeMeta.observationDate}
                </span>
                <span className="pointer-events-none absolute right-3 top-3 rounded bg-[#D64545]/90 px-2 py-1 text-[11px] font-semibold text-white">
                  AFTER · {afterMeta.observationDate}
                </span>
              </div>

              {compareMode === 'slider' && (
                <div className="mx-auto flex max-w-[780px] items-center gap-3 text-xs">
                  <span className="font-medium text-slate-600">Split Position</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sliderPos}
                    onChange={(e) => setSliderPos(Number(e.target.value))}
                    aria-label="Before and after split slider"
                    className="flex-1 accent-[#F28C28]"
                  />
                  <span className="font-mono text-slate-600 w-10 text-right">{sliderPos}%</span>
                </div>
              )}

              {(compareMode === 'opacity' || compareMode === 'heatmap') && (
                <div className="mx-auto flex max-w-[780px] items-center gap-3 text-xs">
                  <span className="font-medium text-slate-600">Overlay Opacity</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={overlayOpacity}
                    onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                    className="flex-1 accent-[#142B45]"
                  />
                  <span className="font-mono text-slate-600 w-10 text-right">
                    {Math.round(overlayOpacity * 100)}%
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Contextual Priority Inputs + Run Analysis */}
          <div className="rounded-lg border border-slate-200 bg-[#F4F7FA]/60 p-4 space-y-3">
            <p className="text-xs font-semibold text-[#142B45]">
              Emergency Prioritization Context (Optional Field Reports)
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600">Disaster Severity</span>
                <select
                  value={priorityCtx.disasterSeverity}
                  onChange={(e) => setPriorityCtx((p) => ({ ...p, disasterSeverity: e.target.value as SatellitePriorityInputs['disasterSeverity'] }))}
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1.5"
                >
                  <option value="Severe">Severe</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Low">Low</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Population Exposure</span>
                <select
                  value={priorityCtx.populationExposure}
                  onChange={(e) => setPriorityCtx((p) => ({ ...p, populationExposure: e.target.value as SatellitePriorityInputs['populationExposure'] }))}
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1.5"
                >
                  <option value="High">High</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Low">Low</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Building Density</span>
                <select
                  value={priorityCtx.buildingDensity}
                  onChange={(e) => setPriorityCtx((p) => ({ ...p, buildingDensity: e.target.value as SatellitePriorityInputs['buildingDensity'] }))}
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1.5"
                >
                  <option value="High">High</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Low">Low</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Road Accessibility</span>
                <select
                  value={priorityCtx.roadAccessibility}
                  onChange={(e) => setPriorityCtx((p) => ({ ...p, roadAccessibility: e.target.value as SatellitePriorityInputs['roadAccessibility'] }))}
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1.5"
                >
                  <option value="Unknown">Unknown</option>
                  <option value="Open">Open</option>
                  <option value="Partial">Partial</option>
                  <option value="Blocked">Blocked</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={priorityCtx.reportedTrappedOrCasualties}
                    onChange={(e) => setPriorityCtx((p) => ({ ...p, reportedTrappedOrCasualties: e.target.checked }))}
                    className="accent-[#D64545]"
                  />
                  <span>Reported casualties or trapped people</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={priorityCtx.officialReportsPresent}
                    onChange={(e) => setPriorityCtx((p) => ({ ...p, officialReportsPresent: e.target.checked }))}
                    className="accent-[#142B45]"
                  />
                  <span>Official agency damage reports</span>
                </label>
              </div>
              <button
                type="button"
                disabled={analyzing}
                onClick={handleRunAnalysis}
                className="inline-flex items-center gap-2 rounded-lg bg-[#F28C28] px-5 py-2.5 text-sm font-semibold text-[#142B45] hover:bg-[#D9791C] disabled:opacity-60"
              >
                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                <span>{analyzing ? 'Analyzing Pair...' : 'Run AI Change Detection'}</span>
              </button>
            </div>

            {progressStage && (
              <div className="flex items-center gap-2 rounded-md bg-white px-3 py-2 text-xs font-medium text-[#142B45] border border-slate-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F28C28]" />
                <span>{progressStage}</span>
              </div>
            )}
            {analysisError && (
              <div className="flex items-start gap-2 rounded-md border border-[#FAD7AE] bg-[#FFF5E9] px-3 py-2 text-xs text-[#9A4E08]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{analysisError}</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Step 3: Results, Heatmap Map, AI Explanation & Priorities */}
      {activeRecord && (
        <div className="space-y-5">
          {/* Action Header */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-bold text-[#142B45]">
                  {activeRecord.reportId} · {activeRecord.locationName}
                </h3>
                {activeRecord.isDemo && (
                  <span className="rounded bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E]">
                    DEMONSTRATION SAMPLE
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                {activeRecord.disasterType} · {activeRecord.beforeImage.observationDate} → {activeRecord.afterImage.observationDate} · Alignment shift ({activeRecord.metrics.alignmentShiftX}px, {activeRecord.metrics.alignmentShiftY}px) · Confidence: {activeRecord.metrics.confidenceLevel}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenOnGlobalMap(activeRecord)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-[#142B45] hover:bg-slate-50"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>View on Global Map</span>
              </button>
              <button
                type="button"
                onClick={() => downloadSatelliteComparisonPdf(activeRecord, settings)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#142B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3B5E]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF Report</span>
              </button>
            </div>
          </section>

          {/* Affected Area Analysis KPIs */}
          <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-medium text-slate-500">Area Analyzed</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#142B45]">
                {activeRecord.metrics.totalAreaKm2 != null ? `${activeRecord.metrics.totalAreaKm2}` : 'N/A'}
              </p>
              <p className="text-[10.5px] text-slate-400">km²</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-medium text-slate-500">Est. Changed Area</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#F28C28]">
                {activeRecord.metrics.changedAreaKm2 != null ? `${activeRecord.metrics.changedAreaKm2}` : 'N/A'}
              </p>
              <p className="text-[10.5px] text-slate-400">km² (R+O+Y cells)</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-medium text-slate-500">RED Urgent Cells</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#D64545]">
                {activeRecord.metrics.redZones}
              </p>
              <p className="text-[10.5px] text-slate-400">Highest change</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-medium text-slate-500">ORANGE Cells</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#B85E0A]">
                {activeRecord.metrics.orangeZones}
              </p>
              <p className="text-[10.5px] text-slate-400">Substantial shift</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-medium text-slate-500">GREEN Minimal</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#269B69]">
                {activeRecord.metrics.greenZones}
              </p>
              <p className="text-[10.5px] text-slate-400">Not certified safe</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-medium text-slate-500">GREY Obscured</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-slate-500">
                {activeRecord.metrics.greyZones}
              </p>
              <p className="text-[10.5px] text-slate-400">{activeRecord.metrics.cloudMaskedPct}% cloud masked</p>
            </div>
          </section>

          <p className="rounded-lg border border-slate-200 bg-[#F4F7FA] px-4 py-2.5 text-xs text-slate-600">
            <strong>Measurement & Verification Caveat:</strong> {activeRecord.metrics.measurementNote} Detected pixel changes highlight areas for field verification—they are NOT confirmed building collapses or structural safety certifications.
          </p>

          {/* Map Heatmap Overlay + AI Explanation */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#142B45]">
                  Georeferenced Damage Intensity Heatmap
                </span>
                <div className="flex flex-wrap items-center gap-3 text-slate-700">
                  <label className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={showBeforeOnMap} onChange={(e) => setShowBeforeOnMap(e.target.checked)} />
                    <span>Before</span>
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={showAfterOnMap} onChange={(e) => setShowAfterOnMap(e.target.checked)} />
                    <span>After</span>
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={showHeatmapOnMap} onChange={(e) => setShowHeatmapOnMap(e.target.checked)} className="accent-[#D64545]" />
                    <span>Heatmap</span>
                  </label>
                </div>
              </div>
              <LeafletMap
                center={[activeRecord.centerLat, activeRecord.centerLng]}
                zoom={12}
                baseStyle="satellite"
                imageOverlays={mapOverlays}
                rectangles={mapRectangles}
                fitBoundsTarget={heatmapFocus}
                className="h-[380px] w-full rounded-lg"
              />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                {(['RED', 'ORANGE', 'YELLOW', 'GREEN', 'GREY'] as const).map((k) => (
                  <span key={k} className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: DAMAGE_ZONE_COLORS[k] }} />
                    <span><strong>{k}</strong>: {DAMAGE_ZONE_LABELS[k]}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 lg:col-span-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#F28C28]" />
                <h3 className="text-sm font-semibold text-[#142B45]">
                  Gemini Vision Change Analysis
                </h3>
              </div>
              {activeRecord.aiExplanation ? (
                <div className="space-y-3 text-xs leading-relaxed text-slate-700">
                  <p className="font-medium text-[#142B45]">{activeRecord.aiExplanation.summary}</p>
                  <div className="rounded-lg bg-[#F4F7FA] p-3">
                    <p className="font-semibold text-[#142B45]">Disaster Damage vs. Environmental Change</p>
                    <p className="mt-1">{activeRecord.aiExplanation.environmentalVsDamageNote}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#142B45]">Detected Visual Changes</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {activeRecord.aiExplanation.visualChangesDetected.map((v, i) => (
                        <li key={i}>{v}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-[#142B45]">Road Access & Debris</p>
                    <p className="mt-0.5">{activeRecord.aiExplanation.roadAccessAndDebrisNote}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#142B45]">Recommended Inspection Actions</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {activeRecord.aiExplanation.recommendedInspectionActions.map((v, i) => (
                        <li key={i}>{v}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                    <p className="font-semibold text-slate-600">Limitations & Uncertainties</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {[...activeRecord.aiExplanation.uncertainOrObscuredAreas, ...activeRecord.aiExplanation.limitations].slice(0, 5).map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-200 bg-[#F4F7FA]/60 p-4 text-xs text-slate-600">
                  Algorithmic pixel change detection completed. Gemini Vision narrative explanation was unavailable for this run (ensure GEMINI_API_KEY is configured in Settings &gt; Secrets, then retry).
                </div>
              )}
            </div>
          </div>

          {/* Prioritized Region Cards */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#142B45]">
                Emergency Inspection Priority Regions ({activeRecord.regions.length})
              </h3>
              <span className="text-xs text-slate-500">
                Click any region to zoom on heatmap
              </span>
            </div>
            {activeRecord.regions.length === 0 ? (
              <p className="flex items-center gap-2 text-xs text-slate-600">
                <CheckCircle2 className="h-4 w-4 text-[#269B69]" />
                No high-change regions exceeded thresholds in this comparison. Note: minimal satellite change does not certify structural safety.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {activeRecord.regions.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => zoomToRegion(r)}
                    className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-[#142B45]/40 hover:bg-[#F4F7FA]/40"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className={`rounded border px-2 py-0.5 text-[10.5px] font-bold ${priorityBadgeStyle(r.priority)}`}>
                        {r.priority}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: DAMAGE_ZONE_COLORS[r.severity] }}>
                        <span className="h-2 w-2 rounded-full" style={{ background: DAMAGE_ZONE_COLORS[r.severity] }} />
                        {r.severity}
                      </span>
                    </div>
                    <p className="mt-2 text-xs font-semibold text-[#142B45]">{r.label}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {r.areaKm2 != null ? `Est. ${r.areaKm2} km² · ` : ''}Score {Math.round(r.changeScore * 100)}/100
                    </p>
                    <p className="mt-1.5 text-[11.5px] text-slate-700">{r.changeIndicators[0]}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500 line-clamp-2">
                      <strong>Reason:</strong> {r.priorityReasons[0]}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Saved Comparisons History */}
      {comparisons.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#142B45]">
            Saved Satellite Comparisons ({comparisons.length})
          </h3>
          <div className="divide-y divide-slate-100">
            {comparisons.map((rec) => (
              <div key={rec.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#142B45] truncate">{rec.locationName}</span>
                    {rec.isDemo && (
                      <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E]">DEMO</span>
                    )}
                  </div>
                  <p className="text-slate-500">
                    {rec.reportId} · {rec.disasterType} · {rec.beforeImage.observationDate} → {rec.afterImage.observationDate} · R:{rec.metrics.redZones} O:{rec.metrics.orangeZones}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRecord(rec);
                      setHeatmapFocus({
                        bounds: [
                          [rec.bounds.south, rec.bounds.west],
                          [rec.bounds.north, rec.bounds.east],
                        ],
                        key: Date.now(),
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1.5 font-medium text-[#142B45] hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Open</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(rec)}
                    aria-label={`Delete comparison ${rec.reportId}`}
                    className="rounded p-1.5 text-slate-400 hover:text-[#D64545]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete satellite comparison?"
        description={deleteTarget ? `Remove report ${deleteTarget.reportId} (${deleteTarget.locationName}) from local history?` : ''}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteComparison(deleteTarget.id);
            if (activeRecord?.id === deleteTarget.id) setActiveRecord(null);
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
