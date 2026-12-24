import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardStats,
  filterBuildingRecords,
  validateAnalyzeForm,
  validateCoordinates,
  validateImageFile,
} from './validation';
import type { BuildingRecord } from '../types';

test('validateImageFile rejects unsupported MIME types and oversized files', () => {
  assert.equal(validateImageFile({ type: 'image/gif', size: 1000 }).valid, false);
  assert.equal(
    validateImageFile({ type: 'image/jpeg', size: 10 * 1024 * 1024 }).valid,
    false
  );
  assert.equal(validateImageFile({ type: 'image/png', size: 0 }).valid, false);
  assert.equal(validateImageFile({ type: 'image/webp', size: 2048 }).valid, true);
});

test('validateCoordinates validates bounds and optional pairs', () => {
  assert.equal(validateCoordinates('', '').valid, true);
  assert.equal(validateCoordinates('12.97', '').valid, false);
  assert.equal(validateCoordinates('95', '77').valid, false);
  assert.equal(validateCoordinates('12', '200').valid, false);
  const ok = validateCoordinates('12.9715987', '77.5945627');
  assert.equal(ok.valid, true);
  assert.equal(ok.latitude, 12.971599);
  assert.equal(ok.longitude, 77.594563);
});

test('validateAnalyzeForm catches missing required fields', () => {
  const errs = validateAnalyzeForm({
    hasImage: false,
    buildingId: ' ',
    buildingName: '',
    location: '',
    latitudeStr: '10',
    longitudeStr: '',
  });
  assert.ok(errs.image);
  assert.ok(errs.buildingId);
  assert.ok(errs.buildingName);
  assert.ok(errs.location);
  assert.ok(errs.coordinates);
});

const makeRecord = (overrides: Partial<BuildingRecord>): BuildingRecord => ({
  id: 'rec-1',
  reportId: 'SS-20261223-ABCD',
  buildingId: 'BLD-101',
  buildingName: 'City Clinic',
  location: 'Sector 4',
  disasterType: 'Earthquake',
  occupancyStatus: 'Occupied',
  reportedInstability: false,
  reportedTrappedOrInjured: false,
  riskOfFurtherDamage: 'Moderate',
  additionalObservations: '',
  imageDataUrl: '',
  imageMimeType: 'image/jpeg',
  imageFileName: 'photo.jpg',
  analysis: {
    damageCategory: 'Severe Visible Damage',
    confidenceLevel: 'High',
    confidenceScore: 84,
    summary: 'Visible shear cracks.',
    visibleIndicators: [],
    observations: [],
    imageEvidence: [],
    recommendedAction: 'Urgent inspection.',
    limitations: [],
  },
  priority: {
    level: 'HIGH',
    score: 78,
    immediateHumanResponse: false,
    actionHeadline: 'Urgent professional inspection',
    actionDetail: 'Dispatch engineer.',
    reasons: [],
  },
  inspectionStatus: 'Pending Review',
  assessedAt: '2026-12-23T01:00:00.000Z',
  updatedAt: '2026-12-23T01:00:00.000Z',
  modelLabel: 'Gemini Vision',
  ...overrides,
});

test('filterBuildingRecords and computeDashboardStats produce accurate counts', () => {
  const records = [
    makeRecord({ id: '1', buildingId: 'A-1', inspectionStatus: 'Pending Review' }),
    makeRecord({
      id: '2',
      buildingId: 'B-2',
      disasterType: 'Flood',
      inspectionStatus: 'Inspected',
      analysis: {
        ...makeRecord({}).analysis,
        damageCategory: 'Minor Visible Damage',
      },
      priority: {
        ...makeRecord({}).priority,
        level: 'LOW',
        score: 20,
      },
    }),
  ];

  const stats = computeDashboardStats(records);
  assert.equal(stats.totalAnalyzed, 2);
  assert.equal(stats.requiringInspection, 1);
  assert.equal(stats.severeDamageCases, 1);
  assert.equal(stats.pendingAssessments, 1);

  const filtered = filterBuildingRecords(records, {
    search: 'b-2',
    priority: 'LOW',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '2');
});
