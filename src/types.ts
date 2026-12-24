export type NavSection =
  | 'dashboard'
  | 'assistant'
  | 'map'
  | 'satellite'
  | 'satellite-compare'
  | 'earthquakes'
  | 'floods'
  | 'cyclones'
  | 'fires'
  | 'other'
  | 'analyze'
  | 'priorities'
  | 'reports'
  | 'alerts'
  | 'settings';

export type AssistantLanguage = 'en' | 'te' | 'hi';

export type DisasterType =
  | 'Earthquake'
  | 'Flood'
  | 'Cyclone'
  | 'Fire'
  | 'Landslide';

export type DamageCategory =
  | 'No Visible Damage'
  | 'Minor Visible Damage'
  | 'Moderate Visible Damage'
  | 'Severe Visible Damage'
  | 'Possible Partial or Complete Collapse';

export type PriorityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type InspectionStatus =
  | 'Pending Review'
  | 'Inspection Scheduled'
  | 'In Progress'
  | 'Inspected'
  | 'Access Restricted';

export type OccupancyStatus =
  | 'Occupied'
  | 'Evacuated'
  | 'Vacant'
  | 'Critical Facility'
  | 'Unknown';

export type FurtherDamageRisk = 'Low' | 'Moderate' | 'High';

export interface VisibleIndicator {
  label: string;
  present: boolean;
  severity: 'None' | 'Minor' | 'Moderate' | 'Severe';
  evidence: string;
}

export interface AIAnalysisResult {
  damageCategory: DamageCategory;
  confidenceLevel: 'High' | 'Medium' | 'Low';
  confidenceScore: number;
  summary: string;
  visibleIndicators: VisibleIndicator[];
  observations: string[];
  imageEvidence: string[];
  recommendedAction: string;
  limitations: string[];
}

export interface PriorityAssignment {
  level: PriorityLevel;
  score: number;
  immediateHumanResponse: boolean;
  actionHeadline: string;
  actionDetail: string;
  reasons: string[];
}

export interface BuildingRecord {
  id: string;
  reportId: string;
  buildingId: string;
  buildingName: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  disasterType: DisasterType;
  occupancyStatus: OccupancyStatus;
  reportedInstability: boolean;
  reportedTrappedOrInjured: boolean;
  riskOfFurtherDamage: FurtherDamageRisk;
  additionalObservations: string;
  imageDataUrl: string;
  imageMimeType: string;
  imageFileName: string;
  analysis: AIAnalysisResult;
  priority: PriorityAssignment;
  inspectionStatus: InspectionStatus;
  assessedAt: string;
  updatedAt: string;
  modelLabel: string;
}

export interface SavedLocation {
  id: string;
  label: string;
  buildingId: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  notes: string;
  disasterType: DisasterType;
  createdAt: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'video-frame';
  dataUrl: string;
  note?: string;
}

export interface AssistantMessage {
  id: string;
  threadId?: string;
  role: 'user' | 'assistant';
  content: string;
  language?: AssistantLanguage;
  attachments?: Array<{
    name: string;
    kind: 'image' | 'pdf' | 'video-frame';
    previewUrl?: string;
  }>;
  createdAt: string;
}

export interface ChatThread {
  id: string;
  title: string;
  language: AssistantLanguage;
  messages: AssistantMessage[];
  updatedAt: string;
}

export interface AppSettings {
  inspectorName: string;
  organizationName: string;
  defaultDisasterType: DisasterType;
  showNumericConfidence: boolean;
  preferredLanguage: AssistantLanguage;
}

// --- Live Public Disaster Data Types ---
export interface EarthquakeEvent {
  id: string;
  title: string;
  mag: number;
  place: string;
  time: number;
  updated: number | null;
  depthKm: number;
  lat: number;
  lng: number;
  tsunami: boolean;
  alert: string | null;
  felt: number | null;
  url: string | null;
  status: string;
  source: string;
}

export interface EonetEvent {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  categoryTitle: string;
  date: string;
  closed: string | null;
  status: 'Active Observation' | 'Historical';
  lat: number | null;
  lng: number | null;
  magnitudeValue: number | null;
  magnitudeUnit: string | null;
  sourceUrl: string | null;
  sourceId: string;
  source: string;
}

export interface GdacsEvent {
  id: string;
  eventType: string;
  name: string;
  description: string;
  country: string;
  alertLevel: string;
  severityText: string;
  fromDate: string;
  toDate: string;
  lat: number | null;
  lng: number | null;
  sourceUrl: string;
  source: string;
  official: boolean;
}

export interface FirmsHotspot {
  id: string;
  lat: number;
  lng: number;
  acqDate: string;
  acqTime: string;
  frp: number;
  confidence: string;
  satellite: string;
  source: string;
}

export interface GeocodeResult {
  id: string;
  displayName: string;
  lat: number;
  lng: number;
  type: string;
}

export interface OpenMeteoData {
  latitude: number;
  longitude: number;
  timezone: string;
  current: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    precipitation: number;
    rain: number;
    weather_code: number;
    wind_speed_10m: number;
    wind_gusts_10m: number;
    surface_pressure: number;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    wind_speed_10m_max: number[];
    wind_gusts_10m_max: number[];
  };
}

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  color: string;
  size?: number;
  label: string;
  popupTitle: string;
  popupMeta?: string;
  popupBody?: string;
  popupLink?: string;
  category: string;
  onSelect?: () => void;
}

export interface MapImageOverlayItem {
  id: string;
  bounds: [[number, number], [number, number]];
  url: string;
  opacity: number;
}

export interface MapRectangleItem {
  id: string;
  bounds: [[number, number], [number, number]];
  color: string;
  fillOpacity: number;
  weight?: number;
  popupTitle: string;
  popupMeta?: string;
  popupBody?: string;
  category: string;
  onSelect?: () => void;
}

// --- AI Satellite Before & After Disaster Damage Detection ---
export type SatDisasterType =
  | 'Earthquake'
  | 'Flood'
  | 'Cyclone'
  | 'Landslide'
  | 'Forest Fire'
  | 'Tsunami'
  | 'Volcanic Eruption'
  | 'Other Natural Disaster';

export type DamageZoneSeverity = 'RED' | 'ORANGE' | 'YELLOW' | 'GREEN' | 'GREY';

export type SatPriorityLevel =
  | 'CRITICAL'
  | 'HIGH'
  | 'MEDIUM'
  | 'LOW'
  | 'INSUFFICIENT DATA';

export type SatelliteSourceId =
  | 'nasa-gibs'
  | 'nasa-worldview'
  | 'sentinel-2'
  | 'user-upload'
  | 'demo-sample';

export interface GeoBoundingBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface SatelliteImageMeta {
  dataUrl: string;
  sourceId: SatelliteSourceId;
  sourceLabel: string;
  observationDate: string;
  spatialResolution: string;
  spatialResolutionMeters: number | null;
  cloudCoverPct: number | null;
  availability: 'Available' | 'Partial' | 'Demo Sample';
  note?: string;
}

export interface SentinelSceneResult {
  id: string;
  date: string;
  datetime: string;
  cloudCoverPct: number | null;
  platform: string;
  resolution: string;
  thumbnailUrl: string | null;
  bounds: GeoBoundingBox | null;
  source: string;
}

export interface SatellitePriorityInputs {
  disasterSeverity: 'Severe' | 'Moderate' | 'Low';
  populationExposure: 'High' | 'Moderate' | 'Low' | 'Unknown';
  buildingDensity: 'High' | 'Moderate' | 'Low' | 'Unknown';
  reportedTrappedOrCasualties: boolean;
  roadAccessibility: 'Open' | 'Partial' | 'Blocked' | 'Unknown';
  officialReportsPresent: boolean;
}

export interface DetectedChangeRegion {
  id: string;
  label: string;
  row: number;
  col: number;
  severity: DamageZoneSeverity;
  changeScore: number;
  priority: SatPriorityLevel;
  areaKm2: number | null;
  bounds: GeoBoundingBox;
  centerLat: number;
  centerLng: number;
  changeIndicators: string[];
  priorityReasons: string[];
  recommendedAction: string;
  uncertain: boolean;
}

export interface SatelliteCvMetrics {
  totalAreaKm2: number | null;
  changedAreaKm2: number | null;
  redZones: number;
  orangeZones: number;
  yellowZones: number;
  greenZones: number;
  greyZones: number;
  cloudMaskedPct: number;
  alignmentShiftX: number;
  alignmentShiftY: number;
  alignmentScore: number;
  meanBrightnessShift: number;
  confidenceLevel: 'High' | 'Medium' | 'Low';
  measurementNote: string;
}

export interface SatelliteAiExplanation {
  summary: string;
  visualChangesDetected: string[];
  environmentalVsDamageNote: string;
  roadAccessAndDebrisNote: string;
  uncertainOrObscuredAreas: string[];
  recommendedInspectionActions: string[];
  limitations: string[];
  confidenceLevel: 'High' | 'Medium' | 'Low';
}

export interface SatelliteComparisonRecord {
  id: string;
  reportId: string;
  isDemo: boolean;
  locationName: string;
  disasterType: SatDisasterType;
  bounds: GeoBoundingBox;
  centerLat: number;
  centerLng: number;
  beforeImage: SatelliteImageMeta;
  afterImage: SatelliteImageMeta;
  heatmapDataUrl: string;
  gridRows: number;
  gridCols: number;
  gridSeverities: DamageZoneSeverity[];
  metrics: SatelliteCvMetrics;
  regions: DetectedChangeRegion[];
  priorityContext: SatellitePriorityInputs;
  aiExplanation: SatelliteAiExplanation | null;
  modelLabel: string;
  createdAt: string;
}

