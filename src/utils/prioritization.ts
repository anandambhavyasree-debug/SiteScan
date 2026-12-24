import type {
  DamageCategory,
  DisasterType,
  FurtherDamageRisk,
  OccupancyStatus,
  PriorityAssignment,
  PriorityLevel,
} from '../types';

export interface PrioritizationInput {
  damageCategory: DamageCategory;
  reportedInstability: boolean;
  occupancyStatus: OccupancyStatus;
  reportedTrappedOrInjured: boolean;
  riskOfFurtherDamage: FurtherDamageRisk;
  disasterType: DisasterType;
}

const DAMAGE_BASE_SCORE: Record<DamageCategory, number> = {
  'No Visible Damage': 0,
  'Minor Visible Damage': 20,
  'Moderate Visible Damage': 45,
  'Severe Visible Damage': 72,
  'Possible Partial or Complete Collapse': 92,
};

const ACTION_COPY: Record<PriorityLevel, { headline: string; detail: string }> = {
  CRITICAL: {
    headline: 'Immediate emergency inspection and restricted access assessment',
    detail:
      'Dispatch emergency services or structural triage responders immediately, restrict perimeter access, and do not permit entry until cleared by qualified professionals.',
  },
  HIGH: {
    headline: 'Urgent professional inspection',
    detail:
      'Assign a licensed structural engineer for urgent on-site inspection. Limit occupancy and entry to essential safety personnel pending engineering review.',
  },
  MEDIUM: {
    headline: 'Scheduled professional inspection',
    detail:
      'Queue this structure for a scheduled detailed engineering evaluation and monitor for any progression in visible cracking, deformation, or moisture damage.',
  },
  LOW: {
    headline: 'Routine follow-up inspection',
    detail:
      'Record visual baseline and include in routine post-disaster follow-up rounds. Hidden damage cannot be ruled out from photographs alone.',
  },
};

export function assignEmergencyPriority(
  input: PrioritizationInput
): PriorityAssignment {
  const reasons: string[] = [];
  let score = DAMAGE_BASE_SCORE[input.damageCategory];

  reasons.push(
    `Visible condition classified as "${input.damageCategory}" (+${score} base points).`
  );

  let immediateHumanResponse = false;

  if (input.reportedTrappedOrInjured) {
    immediateHumanResponse = true;
    reasons.push(
      'Life-safety override: People are reported trapped or injured. Flagged for immediate human emergency response regardless of image classification.'
    );
  }

  if (input.reportedInstability) {
    score += 28;
    reasons.push(
      'Reported structural instability such as tilting, shifting, or creaking (+28 points).'
    );
  }

  if (input.occupancyStatus === 'Critical Facility') {
    score += 22;
    reasons.push(
      'Critical facility occupancy (hospital, shelter, utility, or emergency hub) requires expedited triage (+22 points).'
    );
  } else if (input.occupancyStatus === 'Occupied') {
    score += 18;
    reasons.push('Structure is currently reported as occupied (+18 points).');
  } else if (input.occupancyStatus === 'Unknown') {
    score += 10;
    reasons.push(
      'Occupancy status is unknown; conservative risk weighting applied (+10 points).'
    );
  } else if (input.occupancyStatus === 'Evacuated') {
    reasons.push('Structure is reported as evacuated (no occupancy uplift).');
  } else {
    reasons.push('Structure is reported as vacant (no occupancy uplift).');
  }

  if (input.riskOfFurtherDamage === 'High') {
    score += 20;
    reasons.push(
      'High risk of further damage (aftershocks, rising water, active slope movement, or severe weather) (+20 points).'
    );
  } else if (input.riskOfFurtherDamage === 'Moderate') {
    score += 10;
    reasons.push('Moderate risk of further damage noted (+10 points).');
  }

  if (input.disasterType === 'Earthquake' || input.disasterType === 'Landslide') {
    if (
      input.damageCategory === 'Moderate Visible Damage' ||
      input.damageCategory === 'Severe Visible Damage' ||
      input.damageCategory === 'Possible Partial or Complete Collapse'
    ) {
      score += 8;
      reasons.push(
        `${input.disasterType} events carry heightened hidden-damage and secondary-failure risk (+8 points).`
      );
    }
  } else if (input.disasterType === 'Fire') {
    if (
      input.damageCategory === 'Moderate Visible Damage' ||
      input.damageCategory === 'Severe Visible Damage'
    ) {
      score += 6;
      reasons.push(
        'Fire events can compromise structural materials beyond visible soot and charring (+6 points).'
      );
    }
  }

  let level: PriorityLevel;
  if (
    immediateHumanResponse ||
    input.damageCategory === 'Possible Partial or Complete Collapse' ||
    score >= 85
  ) {
    level = 'CRITICAL';
    if (
      !immediateHumanResponse &&
      input.damageCategory === 'Possible Partial or Complete Collapse'
    ) {
      reasons.push(
        'Possible partial or complete collapse automatically escalates to CRITICAL priority.'
      );
    }
  } else if (
    input.damageCategory === 'Severe Visible Damage' ||
    input.reportedInstability ||
    score >= 55
  ) {
    level = 'HIGH';
    if (input.damageCategory === 'Severe Visible Damage' && score < 55) {
      reasons.push('Severe visible damage sets a minimum floor of HIGH priority.');
    }
  } else if (
    input.damageCategory === 'Moderate Visible Damage' ||
    score >= 28
  ) {
    level = 'MEDIUM';
  } else {
    level = 'LOW';
  }

  const finalScore = Math.min(100, Math.max(0, score));
  const action = ACTION_COPY[level];

  return {
    level,
    score: finalScore,
    immediateHumanResponse,
    actionHeadline: immediateHumanResponse
      ? 'Immediate human emergency response & restricted access'
      : action.headline,
    actionDetail: immediateHumanResponse
      ? 'Contact local emergency search-and-rescue and medical services immediately. AI analysis must never delay or replace human emergency response.'
      : action.detail,
    reasons,
  };
}
