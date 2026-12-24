import type {
  DamageZoneSeverity,
  DetectedChangeRegion,
  GeoBoundingBox,
  SatelliteCvMetrics,
  SatellitePriorityInputs,
  SatDisasterType,
  SatPriorityLevel,
} from '../types';

export const SAT_DISASTER_TYPES: SatDisasterType[] = [
  'Earthquake',
  'Flood',
  'Cyclone',
  'Landslide',
  'Forest Fire',
  'Tsunami',
  'Volcanic Eruption',
  'Other Natural Disaster',
];

export const DAMAGE_ZONE_COLORS: Record<DamageZoneSeverity, string> = {
  RED: '#D64545',
  ORANGE: '#F28C28',
  YELLOW: '#EAB308',
  GREEN: '#269B69',
  GREY: '#94A3B8',
};

export const DAMAGE_ZONE_LABELS: Record<DamageZoneSeverity, string> = {
  RED: 'Urgent Inspection Needed',
  ORANGE: 'Substantial Visible Change',
  YELLOW: 'Moderate Visible Change',
  GREEN: 'Minimal Detected Change',
  GREY: 'Insufficient / Cloudy Data',
};

const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;

export function computeBoundingBoxFromCenter(
  lat: number,
  lng: number,
  radiusKm: number
): GeoBoundingBox {
  const safeRadius = Math.max(0.5, Math.min(250, radiusKm));
  const dLat = (safeRadius / EARTH_RADIUS_KM) * (180 / Math.PI);
  const cosLat = Math.max(0.15, Math.cos(lat * DEG_TO_RAD));
  const dLng = dLat / cosLat;
  return {
    south: Math.max(-85, Number((lat - dLat).toFixed(6))),
    north: Math.min(85, Number((lat + dLat).toFixed(6))),
    west: Math.max(-180, Number((lng - dLng).toFixed(6))),
    east: Math.min(180, Number((lng + dLng).toFixed(6))),
  };
}

export function computeBoundingBoxAreaKm2(bounds: GeoBoundingBox): number {
  const dLngRad = Math.abs(bounds.east - bounds.west) * DEG_TO_RAD;
  const sinNorth = Math.sin(bounds.north * DEG_TO_RAD);
  const sinSouth = Math.sin(bounds.south * DEG_TO_RAD);
  const area = EARTH_RADIUS_KM * EARTH_RADIUS_KM * dLngRad * Math.abs(sinNorth - sinSouth);
  return Math.max(0, Number(area.toFixed(3)));
}

export function gridCellBounds(
  bounds: GeoBoundingBox,
  rows: number,
  cols: number,
  row: number,
  col: number
): GeoBoundingBox {
  const latStep = (bounds.north - bounds.south) / rows;
  const lngStep = (bounds.east - bounds.west) / cols;
  const north = bounds.north - row * latStep;
  const south = north - latStep;
  const west = bounds.west + col * lngStep;
  const east = west + lngStep;
  return {
    south: Number(south.toFixed(6)),
    north: Number(north.toFixed(6)),
    west: Number(west.toFixed(6)),
    east: Number(east.toFixed(6)),
  };
}

export function buildWorldviewUrl(
  lat: number,
  lng: number,
  isoDate: string,
  spanDeg = 0.6
): string {
  const w = (lng - spanDeg).toFixed(3);
  const s = (lat - spanDeg * 0.6).toFixed(3);
  const e = (lng + spanDeg).toFixed(3);
  const n = (lat + spanDeg * 0.6).toFixed(3);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : new Date().toISOString().slice(0, 10);
  return `https://worldview.earthdata.nasa.gov/?v=${w},${s},${e},${n}&t=${safeDate}-T00%3A00%3A00Z&l=VIIRS_SNPP_CorrectedReflectance_TrueColor,Reference_Labels_15m,Coastlines_15m`;
}

export interface PriorityEvaluation {
  priority: SatPriorityLevel;
  reasons: string[];
  recommendedAction: string;
  immediateHumanResponse: boolean;
}

export function computeZonePriority(
  severity: DamageZoneSeverity,
  disasterType: SatDisasterType,
  changeScore: number,
  context: SatellitePriorityInputs
): PriorityEvaluation {
  const reasons: string[] = [];
  let immediateHumanResponse = false;

  if (severity === 'GREY') {
    reasons.push(
      'Satellite imagery for this cell is cloudy, missing, obscured, or outside reliable radiometric bounds.'
    );
    return {
      priority: 'INSUFFICIENT DATA',
      reasons,
      recommendedAction:
        'Acquire clearer cloud-free optical/SAR imagery or request ground reconnaissance before ruling out damage.',
      immediateHumanResponse: false,
    };
  }

  let score =
    severity === 'RED' ? 74 : severity === 'ORANGE' ? 54 : severity === 'YELLOW' ? 32 : 12;

  reasons.push(
    `Detected visual change intensity score ${Math.round(changeScore * 100)}/100 (${DAMAGE_ZONE_LABELS[severity]}).`
  );

  if (context.disasterSeverity === 'Severe') {
    score += 12;
    reasons.push(`Event reported as Severe ${disasterType}.`);
  } else if (context.disasterSeverity === 'Moderate') {
    score += 5;
  }

  if (context.populationExposure === 'High') {
    score += 10;
    reasons.push('High reported population exposure in target zone.');
  } else if (context.populationExposure === 'Moderate') {
    score += 4;
  }

  if (context.buildingDensity === 'High') {
    score += 8;
    reasons.push('Dense urban/built-up area increases potential structural exposure.');
  } else if (context.buildingDensity === 'Moderate') {
    score += 3;
  }

  if (context.roadAccessibility === 'Blocked') {
    score += 8;
    reasons.push('Road access reported blocked or disrupted—consider aerial/alternate access.');
  } else if (context.roadAccessibility === 'Partial') {
    score += 4;
    reasons.push('Partial road accessibility restrictions reported.');
  }

  if (context.officialReportsPresent) {
    score += 7;
    reasons.push('Corroborating official agency reports noted for this area.');
  }

  if (context.reportedTrappedOrCasualties) {
    immediateHumanResponse = true;
    reasons.push(
      'IMMEDIATE OVERRIDE: Casualties or trapped people reported—dispatch human emergency response immediately.'
    );
    if (severity === 'RED' || severity === 'ORANGE' || severity === 'YELLOW') {
      return {
        priority: 'CRITICAL',
        reasons,
        recommendedAction:
          'Immediate human search-and-rescue coordination with local emergency authorities. Do not wait for satellite verification.',
        immediateHumanResponse: true,
      };
    }
  }

  if (score >= 76 || severity === 'RED') {
    return {
      priority: 'CRITICAL',
      reasons,
      recommendedAction:
        'Prioritize urgent field inspection and verify visually with qualified engineers or emergency responders.',
      immediateHumanResponse,
    };
  }
  if (score >= 54 || severity === 'ORANGE') {
    return {
      priority: 'HIGH',
      reasons,
      recommendedAction:
        'Schedule rapid ground assessment or high-resolution drone/aerial follow-up for structural and access verification.',
      immediateHumanResponse,
    };
  }
  if (score >= 30 || severity === 'YELLOW') {
    return {
      priority: 'MEDIUM',
      reasons,
      recommendedAction:
        'Include in secondary field screening queue and cross-check with local community/agency reports.',
      immediateHumanResponse,
    };
  }
  return {
    priority: 'LOW',
    reasons: [
      ...reasons,
      'Minimal surface change detected—this does NOT certify structures as safe; verify critical facilities on site.',
    ],
    recommendedAction:
      'Lower inspection urgency relative to Red/Orange zones, while maintaining standard post-disaster monitoring.',
    immediateHumanResponse,
  };
}

export interface AnalyzePixelInput {
  beforeRgba: Uint8ClampedArray;
  afterRgba: Uint8ClampedArray;
  width: number;
  height: number;
  disasterType: SatDisasterType;
  bounds: GeoBoundingBox | null;
  spatialResolutionMeters: number | null;
  autoAlign?: boolean;
  manualOffsetX?: number;
  manualOffsetY?: number;
  gridSize?: number;
  priorityContext: SatellitePriorityInputs;
}

export interface AnalyzePixelOutput {
  gridRows: number;
  gridCols: number;
  gridSeverities: DamageZoneSeverity[];
  gridScores: number[];
  metrics: SatelliteCvMetrics;
  regions: DetectedChangeRegion[];
}

function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isCloudOrNoData(r: number, g: number, b: number, a: number): boolean {
  if (a < 200) return true;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  // Bright low-saturation pixels represent clouds/glare/blank white tiles
  if (maxC >= 232 && sat < 0.14) return true;
  // Pure pitch-black border/no-data fill
  if (r <= 3 && g <= 3 && b <= 3) return true;
  return false;
}

function estimateAlignmentShift(
  bLuma: Float32Array,
  aLuma: Float32Array,
  width: number,
  height: number,
  maxShift = 4
): { dx: number; dy: number; correlation: number } {
  let bestDx = 0;
  let bestDy = 0;
  let bestScore = Infinity;
  let zeroScore = Infinity;

  // Subsample stride for speed while preserving structural edges
  const stride = Math.max(2, Math.floor(Math.min(width, height) / 48));
  for (let dy = -maxShift; dy <= maxShift; dy++) {
    for (let dx = -maxShift; dx <= maxShift; dx++) {
      let sumAbs = 0;
      let count = 0;
      for (let y = maxShift; y < height - maxShift; y += stride) {
        const bRow = y * width;
        const aRow = (y + dy) * width;
        for (let x = maxShift; x < width - maxShift; x += stride) {
          sumAbs += Math.abs(aLuma[aRow + x + dx] - bLuma[bRow + x]);
          count++;
        }
      }
      const sad = count > 0 ? sumAbs / count : Infinity;
      if (dx === 0 && dy === 0) zeroScore = sad;
      if (sad < bestScore) {
        bestScore = sad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  // Only shift if improvement is meaningfully better than zero shift (>2%)
  if (bestScore >= zeroScore * 0.98) {
    return {
      dx: 0,
      dy: 0,
      correlation: Math.max(0, Math.min(1, 1 - zeroScore / 128)),
    };
  }
  return {
    dx: bestDx,
    dy: bestDy,
    correlation: Math.max(0, Math.min(1, 1 - bestScore / 128)),
  };
}

function directionLabel(row: number, col: number, rows: number, cols: number): string {
  const ns = row < rows / 3 ? 'North' : row >= (rows * 2) / 3 ? 'South' : 'Central';
  const ew = col < cols / 3 ? 'West' : col >= (cols * 2) / 3 ? 'East' : '';
  if (ns === 'Central' && !ew) return 'Central Sector';
  return `${ns}${ew ? '-' + ew : ''} Sector`;
}

export function analyzeImagePairPixels(input: AnalyzePixelInput): AnalyzePixelOutput {
  const {
    beforeRgba,
    afterRgba,
    width,
    height,
    disasterType,
    bounds,
    spatialResolutionMeters,
    autoAlign = true,
    manualOffsetX = 0,
    manualOffsetY = 0,
    priorityContext,
  } = input;

  const gridRows = input.gridSize ?? 10;
  const gridCols = input.gridSize ?? 10;
  const totalPixels = width * height;

  const bLuma = new Float32Array(totalPixels);
  const aLuma = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    bLuma[i] = luma(beforeRgba[p], beforeRgba[p + 1], beforeRgba[p + 2]);
    aLuma[i] = luma(afterRgba[p], afterRgba[p + 1], afterRgba[p + 2]);
  }

  let shiftX = manualOffsetX;
  let shiftY = manualOffsetY;
  let alignmentScore = 0.85;
  if (autoAlign) {
    const est = estimateAlignmentShift(bLuma, aLuma, width, height, 4);
    shiftX += est.dx;
    shiftY += est.dy;
    alignmentScore = est.correlation;
  } else {
    const zero = estimateAlignmentShift(bLuma, aLuma, width, height, 0);
    alignmentScore = zero.correlation;
  }

  // Radiometric normalization stats across valid (non-cloud/non-nodata) overlapping pixels
  let validCount = 0;
  let sumB = 0;
  let sumA = 0;
  let sumB2 = 0;
  let sumA2 = 0;

  for (let y = 0; y < height; y++) {
    const ay = y + shiftY;
    if (ay < 0 || ay >= height) continue;
    for (let x = 0; x < width; x++) {
      const ax = x + shiftX;
      if (ax < 0 || ax >= width) continue;
      const bi = (y * width + x) * 4;
      const ai = (ay * width + ax) * 4;
      if (
        isCloudOrNoData(beforeRgba[bi], beforeRgba[bi + 1], beforeRgba[bi + 2], beforeRgba[bi + 3]) ||
        isCloudOrNoData(afterRgba[ai], afterRgba[ai + 1], afterRgba[ai + 2], afterRgba[ai + 3])
      ) {
        continue;
      }
      const lb = bLuma[y * width + x];
      const la = aLuma[ay * width + ax];
      sumB += lb;
      sumA += la;
      sumB2 += lb * lb;
      sumA2 += la * la;
      validCount++;
    }
  }

  const meanB = validCount > 0 ? sumB / validCount : 128;
  const meanA = validCount > 0 ? sumA / validCount : 128;
  const stdB =
    validCount > 1 ? Math.sqrt(Math.max(1, sumB2 / validCount - meanB * meanB)) : 1;
  const stdA =
    validCount > 1 ? Math.sqrt(Math.max(1, sumA2 / validCount - meanA * meanA)) : 1;
  const gain = Math.max(0.75, Math.min(1.35, stdB / stdA));
  const brightnessShift = Number((meanA - meanB).toFixed(1));

  const gridSeverities: DamageZoneSeverity[] = [];
  const gridScores: number[] = [];
  const cellW = width / gridCols;
  const cellH = height / gridRows;

  let redCount = 0;
  let orangeCount = 0;
  let yellowCount = 0;
  let greenCount = 0;
  let greyCount = 0;
  let totalCloudPixels = 0;

  const cellStats: Array<{
    row: number;
    col: number;
    severity: DamageZoneSeverity;
    score: number;
    changeRatio: number;
    cloudRatio: number;
    dominantCue: string;
  }> = [];

  for (let r = 0; r < gridRows; r++) {
    const y0 = Math.floor(r * cellH);
    const y1 = Math.min(height, Math.floor((r + 1) * cellH));
    for (let c = 0; c < gridCols; c++) {
      const x0 = Math.floor(c * cellW);
      const x1 = Math.min(width, Math.floor((c + 1) * cellW));

      let cellTotal = 0;
      let cellCloud = 0;
      let cellValid = 0;
      let cellChangeSum = 0;
      let cellStrongPixels = 0;

      let waterCueSum = 0;
      let vegLossSum = 0;
      let edgeDisruptSum = 0;
      let soilDebrisSum = 0;

      for (let y = y0; y < y1; y++) {
        const ay = y + shiftY;
        for (let x = x0; x < x1; x++) {
          const ax = x + shiftX;
          cellTotal++;
          if (ay < 0 || ay >= height || ax < 0 || ax >= width) {
            cellCloud++;
            totalCloudPixels++;
            continue;
          }
          const bi = (y * width + x) * 4;
          const ai = (ay * width + ax) * 4;
          const br = beforeRgba[bi];
          const bg = beforeRgba[bi + 1];
          const bb = beforeRgba[bi + 2];
          const ba = beforeRgba[bi + 3];
          const ar = afterRgba[ai];
          const ag = afterRgba[ai + 1];
          const ab = afterRgba[ai + 2];
          const aa = afterRgba[ai + 3];

          if (isCloudOrNoData(br, bg, bb, ba) || isCloudOrNoData(ar, ag, ab, aa)) {
            cellCloud++;
            totalCloudPixels++;
            continue;
          }

          cellValid++;
          const lb = bLuma[y * width + x];
          const laRaw = aLuma[ay * width + ax];
          const laNorm = (laRaw - meanA) * gain + meanB;
          const lumaDiff = Math.abs(laNorm - lb) / 255;
          const colorDiff =
            (Math.abs(ar - br) + Math.abs(ag - bg) + Math.abs(ab - bb)) / (3 * 255);

          // Local edge-gradient magnitude change (structural disruption proxy)
          let edgeDelta = 0;
          if (x > 0 && y > 0 && ax > 0 && ay > 0) {
            const bGx = Math.abs(bLuma[y * width + x] - bLuma[y * width + (x - 1)]);
            const bGy = Math.abs(bLuma[y * width + x] - bLuma[(y - 1) * width + x]);
            const aGx = Math.abs(aLuma[ay * width + ax] - aLuma[ay * width + (ax - 1)]);
            const aGy = Math.abs(aLuma[ay * width + ax] - aLuma[(ay - 1) * width + ax]);
            edgeDelta = Math.abs(aGx + aGy - (bGx + bGy)) / 255;
          }

          // Excess Green vegetation index loss (ExG = 2G - R - B)
          const bExG = (2 * bg - br - bb) / 255;
          const aExG = (2 * ag - ar - ab) / 255;
          const vegDrop = Math.max(0, bExG - aExG);

          // Muddy floodwater / sediment / open water shift
          const muddyDelta =
            Math.max(0, (ar + ag) / 2 - ab - ((br + bg) / 2 - bb)) / 255;
          const blueWaterDelta = Math.max(0, (ab - ar) - (bb - br)) / 255;
          const waterCue = Math.max(
            blueWaterDelta,
            bExG > 0.08 && aExG < bExG - 0.12 ? vegDrop * 0.9 + muddyDelta * 0.6 : 0
          );

          // Disaster-specific weighting
          let pixelScore = 0;
          if (disasterType === 'Flood' || disasterType === 'Tsunami') {
            pixelScore = 0.35 * colorDiff + 0.25 * lumaDiff + 0.45 * waterCue + 0.2 * vegDrop;
          } else if (disasterType === 'Forest Fire') {
            const darken = Math.max(0, (lb - laNorm) / 255);
            pixelScore = 0.35 * vegDrop + 0.35 * darken + 0.25 * colorDiff + 0.15 * edgeDelta;
          } else if (disasterType === 'Landslide' || disasterType === 'Volcanic Eruption') {
            pixelScore = 0.3 * vegDrop + 0.35 * colorDiff + 0.25 * edgeDelta + 0.2 * lumaDiff;
          } else {
            // Earthquake, Cyclone, Other structural change
            pixelScore = 0.4 * colorDiff + 0.28 * lumaDiff + 0.42 * edgeDelta + 0.1 * vegDrop;
          }

          const clamped = Math.min(1, pixelScore);
          cellChangeSum += clamped;
          if (clamped >= 0.19) cellStrongPixels++;

          waterCueSum += waterCue;
          vegLossSum += vegDrop;
          edgeDisruptSum += edgeDelta;
          soilDebrisSum += colorDiff;
        }
      }

      const cloudRatio = cellTotal > 0 ? cellCloud / cellTotal : 1;
      if (cloudRatio > 0.45 || cellValid < Math.max(4, cellTotal * 0.25)) {
        gridSeverities.push('GREY');
        gridScores.push(0);
        greyCount++;
        cellStats.push({
          row: r,
          col: c,
          severity: 'GREY',
          score: 0,
          changeRatio: 0,
          cloudRatio,
          dominantCue: 'Cloud cover, glare, or missing imagery',
        });
        continue;
      }

      const avgScore = cellChangeSum / cellValid;
      const strongRatio = cellStrongPixels / cellValid;
      // Combine mean change + fraction of strongly altered pixels so localized collapses stand out
      const combined = Math.min(1, avgScore * 2.1 + strongRatio * 0.55);

      let severity: DamageZoneSeverity = 'GREEN';
      if (combined >= 0.46) severity = 'RED';
      else if (combined >= 0.30) severity = 'ORANGE';
      else if (combined >= 0.17) severity = 'YELLOW';
      else severity = 'GREEN';

      if (severity === 'RED') redCount++;
      else if (severity === 'ORANGE') orangeCount++;
      else if (severity === 'YELLOW') yellowCount++;
      else greenCount++;

      const cues = [
        { label: 'Water/flood surface inundation', v: waterCueSum / cellValid },
        { label: 'Vegetation/canopy cover loss', v: vegLossSum / cellValid },
        { label: 'Structural edge / texture disruption', v: edgeDisruptSum / cellValid },
        { label: 'Surface debris / spectral shift', v: soilDebrisSum / cellValid },
      ].sort((a, b) => b.v - a.v);

      gridSeverities.push(severity);
      gridScores.push(Number(combined.toFixed(3)));
      cellStats.push({
        row: r,
        col: c,
        severity,
        score: combined,
        changeRatio: strongRatio,
        cloudRatio,
        dominantCue: cues[0].label,
      });
    }
  }

  const totalAreaKm2 = bounds ? computeBoundingBoxAreaKm2(bounds) : null;
  const totalCells = gridRows * gridCols;
  const nonGreyCells = totalCells - greyCount;
  const cloudPct = Number(((totalCloudPixels / Math.max(1, totalPixels)) * 100).toFixed(1));

  // Only report km² area measurements when geographic bounds exist AND resolution isn't prohibitively coarse
  const reliableGeoMeasurement = Boolean(
    bounds && (spatialResolutionMeters == null || spatialResolutionMeters <= 500)
  );
  const changedCells = redCount + orangeCount + yellowCount;
  const cellAreaKm2 = totalAreaKm2 != null ? totalAreaKm2 / totalCells : null;
  const changedAreaKm2 =
    reliableGeoMeasurement && cellAreaKm2 != null
      ? Number((changedCells * cellAreaKm2).toFixed(3))
      : null;

  // Build ranked detected change regions (all RED, ORANGE, and top YELLOW + GREY if significant)
  const significant = cellStats
    .filter((cs) => cs.severity === 'RED' || cs.severity === 'ORANGE' || cs.severity === 'YELLOW')
    .sort((a, b) => b.score - a.score)
    .slice(0, 14);

  const regions: DetectedChangeRegion[] = significant.map((cs, idx) => {
    const evalP = computeZonePriority(cs.severity, disasterType, cs.score, priorityContext);
    const cellBounds = bounds
      ? gridCellBounds(bounds, gridRows, gridCols, cs.row, cs.col)
      : { south: 0, north: 0, west: 0, east: 0 };
    return {
      id: `reg-${cs.row}-${cs.col}-${idx}`,
      label: `${directionLabel(cs.row, cs.col, gridRows, gridCols)} (Cell ${cs.row + 1},${cs.col + 1})`,
      row: cs.row,
      col: cs.col,
      severity: cs.severity,
      changeScore: Number(cs.score.toFixed(3)),
      priority: evalP.priority,
      areaKm2: reliableGeoMeasurement && cellAreaKm2 != null ? Number(cellAreaKm2.toFixed(3)) : null,
      bounds: cellBounds,
      centerLat: Number(((cellBounds.north + cellBounds.south) / 2).toFixed(5)),
      centerLng: Number(((cellBounds.east + cellBounds.west) / 2).toFixed(5)),
      changeIndicators: [
        cs.dominantCue,
        `${Math.round(cs.changeRatio * 100)}% of cell pixels shifted meaningfully`,
        cs.cloudRatio > 0.1
          ? `${Math.round(cs.cloudRatio * 100)}% cloud/glare pixels masked out`
          : 'Clear optical coverage in cell',
      ],
      priorityReasons: evalP.reasons,
      recommendedAction: evalP.recommendedAction,
      uncertain: cs.cloudRatio > 0.25,
    };
  });

  // Add one summary GREY region if cloudy/unavailable cells are substantial
  if (greyCount > 0) {
    const firstGrey = cellStats.find((c) => c.severity === 'GREY');
    if (firstGrey) {
      const cellBounds = bounds
        ? gridCellBounds(bounds, gridRows, gridCols, firstGrey.row, firstGrey.col)
        : { south: 0, north: 0, west: 0, east: 0 };
      const greyEval = computeZonePriority('GREY', disasterType, 0, priorityContext);
      regions.push({
        id: 'reg-insufficient-summary',
        label: `${greyCount} Obscured / Insufficient Data Cell${greyCount === 1 ? '' : 's'}`,
        row: firstGrey.row,
        col: firstGrey.col,
        severity: 'GREY',
        changeScore: 0,
        priority: 'INSUFFICIENT DATA',
        areaKm2:
          reliableGeoMeasurement && cellAreaKm2 != null
            ? Number((greyCount * cellAreaKm2).toFixed(3))
            : null,
        bounds: cellBounds,
        centerLat: Number(((cellBounds.north + cellBounds.south) / 2).toFixed(5)),
        centerLng: Number(((cellBounds.east + cellBounds.west) / 2).toFixed(5)),
        changeIndicators: ['Cloud cover, glare, or missing historical tiles detected'],
        priorityReasons: greyEval.reasons,
        recommendedAction: greyEval.recommendedAction,
        uncertain: true,
      });
    }
  }

  let confidenceLevel: 'High' | 'Medium' | 'Low' = 'Medium';
  if (nonGreyCells < totalCells * 0.45 || alignmentScore < 0.55) {
    confidenceLevel = 'Low';
  } else if (cloudPct < 10 && alignmentScore >= 0.78 && Math.abs(brightnessShift) < 28) {
    confidenceLevel = 'High';
  }

  return {
    gridRows,
    gridCols,
    gridSeverities,
    gridScores,
    regions,
    metrics: {
      totalAreaKm2: reliableGeoMeasurement ? totalAreaKm2 : null,
      changedAreaKm2,
      redZones: redCount,
      orangeZones: orangeCount,
      yellowZones: yellowCount,
      greenZones: greenCount,
      greyZones: greyCount,
      cloudMaskedPct: cloudPct,
      alignmentShiftX: shiftX,
      alignmentShiftY: shiftY,
      alignmentScore: Number(alignmentScore.toFixed(3)),
      meanBrightnessShift: brightnessShift,
      confidenceLevel,
      measurementNote: !bounds
        ? 'No geographic bounding box set; area in km² is not calculated.'
        : !reliableGeoMeasurement
          ? 'Spatial resolution is too coarse (>500m) for reliable local damage area measurement.'
          : spatialResolutionMeters != null && spatialResolutionMeters >= 200
            ? `Calculated from ~${spatialResolutionMeters}m satellite bounds; regional scale only (insufficient for individual building roofs).`
            : 'Calculated from aligned georeferenced bounds. Surface change does not equal confirmed structural damage.',
    },
  };
}

// --- Browser Canvas Helpers ---
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load satellite image.'));
    img.src = src;
  });
}

export async function rasterizePairToRgba(
  beforeSrc: string,
  afterSrc: string,
  targetSize = 240
): Promise<{ beforeRgba: Uint8ClampedArray; afterRgba: Uint8ClampedArray; width: number; height: number }> {
  const [imgB, imgA] = await Promise.all([loadImageElement(beforeSrc), loadImageElement(afterSrc)]);
  const width = targetSize;
  const height = targetSize;

  const drawTo = (img: HTMLImageElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height).data;
  };

  return {
    beforeRgba: drawTo(imgB),
    afterRgba: drawTo(imgA),
    width,
    height,
  };
}

export function renderHeatmapDataUrl(
  gridSeverities: DamageZoneSeverity[],
  rows: number,
  cols: number,
  width = 480,
  height = 480
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const cw = width / cols;
  const ch = height / rows;

  const fills: Record<DamageZoneSeverity, string> = {
    RED: 'rgba(214, 69, 69, 0.58)',
    ORANGE: 'rgba(242, 140, 40, 0.48)',
    YELLOW: 'rgba(234, 179, 8, 0.36)',
    GREEN: 'rgba(38, 155, 105, 0.14)',
    GREY: 'rgba(148, 163, 184, 0.55)',
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sev = gridSeverities[r * cols + c] || 'GREY';
      ctx.fillStyle = fills[sev];
      ctx.fillRect(c * cw, r * ch, Math.ceil(cw), Math.ceil(ch));
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(c * cw + 0.5, r * ch + 0.5, cw - 1, ch - 1);
    }
  }
  return canvas.toDataURL('image/png');
}

function latLngToTile(lat: number, lng: number, z: number): { x: number; y: number } {
  const n = Math.pow(2, z);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = lat * DEG_TO_RAD;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

/**
 * Fetches real NASA GIBS WMTS tiles via the server-side allowlisted proxy
 * and stitches them into a single georeferenced canvas cropped tightly to bounds.
 */
export async function fetchGibsCompositeImage(
  layerId: string,
  isoDate: string,
  bounds: GeoBoundingBox,
  zoom: number
): Promise<{ dataUrl: string; missingTiles: number; totalTiles: number; blankPct: number }> {
  const nw = latLngToTile(bounds.north, bounds.west, zoom);
  const se = latLngToTile(bounds.south, bounds.east, zoom);
  const minX = Math.min(nw.x, se.x);
  const maxX = Math.max(nw.x, se.x);
  const minY = Math.min(nw.y, se.y);
  const maxY = Math.max(nw.y, se.y);

  const tilesX = Math.min(4, maxX - minX + 1);
  const tilesY = Math.min(4, maxY - minY + 1);
  const tileSize = 256;

  const stitched = document.createElement('canvas');
  stitched.width = tilesX * tileSize;
  stitched.height = tilesY * tileSize;
  const sCtx = stitched.getContext('2d');
  if (!sCtx) throw new Error('Canvas context unavailable.');

  let missingTiles = 0;
  const totalTiles = tilesX * tilesY;

  const tasks: Array<Promise<void>> = [];
  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      const gx = minX + tx;
      const gy = minY + ty;
      const url = `/api/satellite-tile?layer=${encodeURIComponent(layerId)}&date=${encodeURIComponent(isoDate)}&z=${zoom}&y=${gy}&x=${gx}`;
      tasks.push(
        loadImageElement(url)
          .then((img) => {
            sCtx.drawImage(img, tx * tileSize, ty * tileSize, tileSize, tileSize);
          })
          .catch(() => {
            missingTiles++;
          })
      );
    }
  }
  await Promise.all(tasks);

  // Measure fraction of blank/transparent pixels honestly
  const imgData = sCtx.getImageData(0, 0, stitched.width, stitched.height).data;
  let blank = 0;
  const step = 16;
  let sampled = 0;
  for (let i = 0; i < imgData.length; i += 4 * step) {
    sampled++;
    if (imgData[i + 3] < 50 || (imgData[i] < 4 && imgData[i + 1] < 4 && imgData[i + 2] < 4)) {
      blank++;
    }
  }
  const blankPct = sampled > 0 ? Number(((blank / sampled) * 100).toFixed(1)) : 100;

  // Crop precisely to bounds within the stitched tile grid
  const n = Math.pow(2, zoom);
  const fracX = (lng: number) => ((lng + 180) / 360) * n - minX;
  const fracY = (lat: number) => {
    const r = lat * DEG_TO_RAD;
    return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - minY;
  };
  const cx0 = Math.max(0, fracX(bounds.west) * tileSize);
  const cy0 = Math.max(0, fracY(bounds.north) * tileSize);
  const cx1 = Math.min(stitched.width, fracX(bounds.east) * tileSize);
  const cy1 = Math.min(stitched.height, fracY(bounds.south) * tileSize);

  const out = document.createElement('canvas');
  out.width = 512;
  out.height = 512;
  const oCtx = out.getContext('2d');
  if (!oCtx) throw new Error('Canvas context unavailable.');
  if (cx1 > cx0 + 4 && cy1 > cy0 + 4) {
    oCtx.drawImage(stitched, cx0, cy0, cx1 - cx0, cy1 - cy0, 0, 0, 512, 512);
  } else {
    oCtx.drawImage(stitched, 0, 0, 512, 512);
  }

  return {
    dataUrl: out.toDataURL('image/jpeg', 0.88),
    missingTiles,
    totalTiles,
    blankPct,
  };
}
