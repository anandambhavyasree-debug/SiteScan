import type {
  BuildingRecord,
  DamageCategory,
  DisasterType,
  InspectionStatus,
  PriorityLevel,
} from '../types';
import { DAMAGE_CATEGORIES, PRIORITY_ORDER } from './constants';

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateImageFile(file: {
  type: string;
  size: number;
  name?: string;
}): ValidationResult {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
    return {
      valid: false,
      error:
        'Unsupported image format. Please upload a JPEG, PNG, or WebP photograph.',
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      error: 'The selected image file is empty. Please choose another file.',
    };
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Image is too large (${mb} MB). Maximum allowed size is 8 MB.`,
    };
  }
  return { valid: true };
}

export function validateCoordinates(
  latStr: string,
  lngStr: string
): { valid: boolean; latitude: number | null; longitude: number | null; error?: string } {
  const latTrim = latStr.trim();
  const lngTrim = lngStr.trim();

  if (!latTrim && !lngTrim) {
    return { valid: true, latitude: null, longitude: null };
  }
  if (!latTrim || !lngTrim) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Please enter both latitude and longitude, or leave both blank.',
    };
  }

  const lat = Number(latTrim);
  const lng = Number(lngTrim);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Coordinates must be valid decimal numbers (e.g., 12.9716, 77.5946).',
    };
  }
  if (lat < -90 || lat > 90) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Latitude must be between -90 and 90 degrees.',
    };
  }
  if (lng < -180 || lng > 180) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Longitude must be between -180 and 180 degrees.',
    };
  }
  return {
    valid: true,
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
  };
}

export function validateAnalyzeForm(input: {
  hasImage: boolean;
  buildingId: string;
  buildingName: string;
  location: string;
  latitudeStr: string;
  longitudeStr: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.hasImage) {
    errors.image = 'Please upload or capture a building photograph first.';
  }
  if (!input.buildingId.trim()) {
    errors.buildingId = 'Enter a unique Building ID (e.g., BLD-104).';
  }
  if (!input.buildingName.trim()) {
    errors.buildingName = 'Enter a building name or description.';
  }
  if (!input.location.trim()) {
    errors.location = 'Enter the building address or sector location.';
  }
  const coords = validateCoordinates(input.latitudeStr, input.longitudeStr);
  if (!coords.valid && coords.error) {
    errors.coordinates = coords.error;
  }
  return errors;
}

export function generateReportId(date = new Date()): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SS-${yyyy}${mm}${dd}-${suffix}`;
}

export function filterBuildingRecords(
  records: BuildingRecord[],
  filters: {
    search?: string;
    damageCategory?: DamageCategory | 'ALL';
    priority?: PriorityLevel | 'ALL';
    disasterType?: DisasterType | 'ALL';
    inspectionStatus?: InspectionStatus | 'ALL';
  }
): BuildingRecord[] {
  const q = (filters.search ?? '').trim().toLowerCase();
  return records
    .filter((rec) => {
      if (
        filters.damageCategory &&
        filters.damageCategory !== 'ALL' &&
        rec.analysis.damageCategory !== filters.damageCategory
      ) {
        return false;
      }
      if (
        filters.priority &&
        filters.priority !== 'ALL' &&
        rec.priority.level !== filters.priority
      ) {
        return false;
      }
      if (
        filters.disasterType &&
        filters.disasterType !== 'ALL' &&
        rec.disasterType !== filters.disasterType
      ) {
        return false;
      }
      if (
        filters.inspectionStatus &&
        filters.inspectionStatus !== 'ALL' &&
        rec.inspectionStatus !== filters.inspectionStatus
      ) {
        return false;
      }
      if (q) {
        const hay = [
          rec.buildingId,
          rec.buildingName,
          rec.reportId,
          rec.location,
          rec.disasterType,
          rec.analysis.damageCategory,
          rec.priority.level,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    })
    .sort((a, b) => new Date(b.assessedAt).getTime() - new Date(a.assessedAt).getTime());
}

export interface DashboardStats {
  totalAnalyzed: number;
  requiringInspection: number;
  severeDamageCases: number;
  pendingAssessments: number;
  immediateLifeSafetyFlags: number;
  damageDistribution: Array<{ name: DamageCategory; count: number }>;
  priorityDistribution: Array<{ level: PriorityLevel; count: number }>;
  disasterDistribution: Array<{ disasterType: DisasterType; count: number }>;
}

export function computeDashboardStats(records: BuildingRecord[]): DashboardStats {
  const damageMap = new Map<DamageCategory, number>(
    DAMAGE_CATEGORIES.map((c) => [c, 0])
  );
  const priorityMap = new Map<PriorityLevel, number>(
    PRIORITY_ORDER.map((p) => [p, 0])
  );
  const disasterMap = new Map<DisasterType, number>([
    ['Earthquake', 0],
    ['Flood', 0],
    ['Cyclone', 0],
    ['Fire', 0],
    ['Landslide', 0],
  ]);

  let requiringInspection = 0;
  let severeDamageCases = 0;
  let pendingAssessments = 0;
  let immediateLifeSafetyFlags = 0;

  for (const rec of records) {
    damageMap.set(
      rec.analysis.damageCategory,
      (damageMap.get(rec.analysis.damageCategory) ?? 0) + 1
    );
    priorityMap.set(
      rec.priority.level,
      (priorityMap.get(rec.priority.level) ?? 0) + 1
    );
    disasterMap.set(
      rec.disasterType,
      (disasterMap.get(rec.disasterType) ?? 0) + 1
    );

    if (rec.inspectionStatus !== 'Inspected') {
      requiringInspection += 1;
    }
    if (
      rec.analysis.damageCategory === 'Severe Visible Damage' ||
      rec.analysis.damageCategory === 'Possible Partial or Complete Collapse'
    ) {
      severeDamageCases += 1;
    }
    if (
      rec.inspectionStatus === 'Pending Review' ||
      rec.inspectionStatus === 'Inspection Scheduled'
    ) {
      pendingAssessments += 1;
    }
    if (rec.priority.immediateHumanResponse) {
      immediateLifeSafetyFlags += 1;
    }
  }

  return {
    totalAnalyzed: records.length,
    requiringInspection,
    severeDamageCases,
    pendingAssessments,
    immediateLifeSafetyFlags,
    damageDistribution: DAMAGE_CATEGORIES.map((name) => ({
      name,
      count: damageMap.get(name) ?? 0,
    })),
    priorityDistribution: PRIORITY_ORDER.map((level) => ({
      level,
      count: priorityMap.get(level) ?? 0,
    })),
    disasterDistribution: Array.from(disasterMap.entries()).map(
      ([disasterType, count]) => ({ disasterType, count })
    ),
  };
}
