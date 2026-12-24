import test from 'node:test';
import assert from 'node:assert/strict';
import { assignEmergencyPriority } from './prioritization';

test('trapped or injured people always triggers CRITICAL immediate human response override', () => {
  const result = assignEmergencyPriority({
    damageCategory: 'No Visible Damage',
    reportedInstability: false,
    occupancyStatus: 'Occupied',
    reportedTrappedOrInjured: true,
    riskOfFurtherDamage: 'Low',
    disasterType: 'Flood',
  });
  assert.equal(result.level, 'CRITICAL');
  assert.equal(result.immediateHumanResponse, true);
  assert.ok(result.reasons.some((r) => r.includes('Life-safety override')));
});

test('possible partial or complete collapse assigns CRITICAL priority', () => {
  const result = assignEmergencyPriority({
    damageCategory: 'Possible Partial or Complete Collapse',
    reportedInstability: false,
    occupancyStatus: 'Vacant',
    reportedTrappedOrInjured: false,
    riskOfFurtherDamage: 'Low',
    disasterType: 'Earthquake',
  });
  assert.equal(result.level, 'CRITICAL');
  assert.equal(result.immediateHumanResponse, false);
});

test('severe visible damage sets minimum floor of HIGH priority even when vacant', () => {
  const result = assignEmergencyPriority({
    damageCategory: 'Severe Visible Damage',
    reportedInstability: false,
    occupancyStatus: 'Vacant',
    reportedTrappedOrInjured: false,
    riskOfFurtherDamage: 'Low',
    disasterType: 'Cyclone',
  });
  assert.equal(result.level, 'HIGH');
  assert.ok(result.score >= 72);
});

test('no visible damage on vacant low-risk building assigns LOW priority', () => {
  const result = assignEmergencyPriority({
    damageCategory: 'No Visible Damage',
    reportedInstability: false,
    occupancyStatus: 'Vacant',
    reportedTrappedOrInjured: false,
    riskOfFurtherDamage: 'Low',
    disasterType: 'Flood',
  });
  assert.equal(result.level, 'LOW');
  assert.equal(result.score, 0);
});

test('critical facility with moderate damage and further risk escalates to CRITICAL', () => {
  const result = assignEmergencyPriority({
    damageCategory: 'Moderate Visible Damage',
    reportedInstability: false,
    occupancyStatus: 'Critical Facility',
    reportedTrappedOrInjured: false,
    riskOfFurtherDamage: 'High',
    disasterType: 'Earthquake',
  });
  assert.equal(result.level, 'CRITICAL');
  assert.ok(result.reasons.some((r) => r.includes('Critical facility')));
});
