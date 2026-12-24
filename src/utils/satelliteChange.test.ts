import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeImagePairPixels,
  computeBoundingBoxAreaKm2,
  computeBoundingBoxFromCenter,
  computeZonePriority,
} from './satelliteChange.ts';

function makeSolidRgba(width: number, height: number, r: number, g: number, b: number): Uint8ClampedArray {
  const arr = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    arr[i * 4] = r;
    arr[i * 4 + 1] = g;
    arr[i * 4 + 2] = b;
    arr[i * 4 + 3] = 255;
  }
  return arr;
}

const DEFAULT_CTX = {
  disasterSeverity: 'Severe' as const,
  populationExposure: 'Moderate' as const,
  buildingDensity: 'Moderate' as const,
  reportedTrappedOrCasualties: false,
  roadAccessibility: 'Open' as const,
  officialReportsPresent: false,
};

test('computeBoundingBoxAreaKm2 returns realistic spherical area', () => {
  const bounds = computeBoundingBoxFromCenter(17.385, 78.4867, 5);
  const area = computeBoundingBoxAreaKm2(bounds);
  // Square with 5km radius => ~10km x 10km = ~100 km2
  assert.ok(area > 90 && area < 110, `Expected ~100 km2, got ${area}`);
});

test('identical images yield GREEN minimal change across every cell', () => {
  const w = 60;
  const h = 60;
  const before = makeSolidRgba(w, h, 80, 120, 75);
  const after = new Uint8ClampedArray(before);
  const result = analyzeImagePairPixels({
    beforeRgba: before,
    afterRgba: after,
    width: w,
    height: h,
    disasterType: 'Earthquake',
    bounds: computeBoundingBoxFromCenter(35.0, 139.0, 5),
    spatialResolutionMeters: 10,
    gridSize: 4,
    priorityContext: DEFAULT_CTX,
  });
  assert.equal(result.metrics.redZones, 0);
  assert.equal(result.metrics.orangeZones, 0);
  assert.equal(result.metrics.greenZones, 16);
  assert.equal(result.metrics.changedAreaKm2, 0);
});

test('localized severe rubble/change flags RED/ORANGE only in altered quadrant', () => {
  const w = 60;
  const h = 60;
  const before = makeSolidRgba(w, h, 65, 115, 65);
  const after = new Uint8ClampedArray(before);
  // Dramatically alter bottom-right quadrant with bright grey/brown checkerboard debris
  for (let y = 30; y < 60; y++) {
    for (let x = 30; x < 60; x++) {
      const idx = (y * w + x) * 4;
      const bright = (x + y) % 2 === 0 ? 210 : 95;
      after[idx] = bright;
      after[idx + 1] = bright - 20;
      after[idx + 2] = bright - 35;
      after[idx + 3] = 255;
    }
  }
  const result = analyzeImagePairPixels({
    beforeRgba: before,
    afterRgba: after,
    width: w,
    height: h,
    disasterType: 'Earthquake',
    bounds: computeBoundingBoxFromCenter(37.5, -122.2, 4),
    spatialResolutionMeters: 10,
    autoAlign: false,
    gridSize: 4,
    priorityContext: DEFAULT_CTX,
  });
  assert.ok(result.metrics.redZones + result.metrics.orangeZones >= 2);
  assert.ok(result.metrics.greenZones >= 8);
  assert.ok((result.metrics.changedAreaKm2 ?? 0) > 0);
});

test('cloud-masked white region is honestly classified GREY (INSUFFICIENT DATA)', () => {
  const w = 40;
  const h = 40;
  const before = makeSolidRgba(w, h, 70, 120, 80);
  const after = makeSolidRgba(w, h, 250, 250, 250);
  const result = analyzeImagePairPixels({
    beforeRgba: before,
    afterRgba: after,
    width: w,
    height: h,
    disasterType: 'Flood',
    bounds: computeBoundingBoxFromCenter(17.5, 78.5, 5),
    spatialResolutionMeters: 250,
    gridSize: 4,
    priorityContext: DEFAULT_CTX,
  });
  assert.equal(result.metrics.greyZones, 16);
  assert.equal(result.metrics.redZones, 0);
  assert.equal(result.regions[0]?.priority, 'INSUFFICIENT DATA');
});

test('computeZonePriority flags trapped/casualties override and never declares GREY safe', () => {
  const override = computeZonePriority('YELLOW', 'Earthquake', 0.25, {
    ...DEFAULT_CTX,
    reportedTrappedOrCasualties: true,
  });
  assert.equal(override.priority, 'CRITICAL');
  assert.equal(override.immediateHumanResponse, true);

  const cloudy = computeZonePriority('GREY', 'Flood', 0.0, DEFAULT_CTX);
  assert.equal(cloudy.priority, 'INSUFFICIENT DATA');
});
