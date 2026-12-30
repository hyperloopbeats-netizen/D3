import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computePowerBreakdown,
  groupMomentumMultiplier,
  lockdownComboMultiplier,
  teamMomentumBonus,
} from './battleMath';
import { configureRoster, COMBAT_PROFILES, getSpawnSlotForUnit } from './combat';
import { chooseTeamPosture, createTacticsState } from './tactics';
import { worldSizeForTeamSize } from './matchConfig';
import { generateTerrain } from './terrain';

const base = { hp: 400, maxHp: 400, weaponTier: 1, upgradeLevel: 0, moduleLevels: {}, stationLevels: {} };

test('power rating grows with personal, station and super upgrades and drops with damage', () => {
  const fresh = computePowerBreakdown(base).rating;
  assert.equal(fresh, 100);
  const upgraded = computePowerBreakdown({ ...base, weaponTier: 3, stationLevels: { power_guns: 4, power_super_rail: 1 } });
  assert.equal(upgraded.personal, 2);
  assert.equal(upgraded.station, 4);
  assert.equal(upgraded.superPts, 1);
  assert.ok(upgraded.rating > fresh);
  const wounded = computePowerBreakdown({ ...base, hp: 100 }).rating;
  assert.ok(wounded < fresh);
});

test('group momentum is even at equal power and bounded either way', () => {
  assert.equal(groupMomentumMultiplier(300, 300), 1);
  assert.equal(groupMomentumMultiplier(300, 0), 1);
  assert.ok(groupMomentumMultiplier(600, 200) > 1.2);
  assert.ok(groupMomentumMultiplier(600, 200) <= 1.32);
  assert.ok(groupMomentumMultiplier(100, 900) >= 0.68);
  assert.ok(groupMomentumMultiplier(100, 900) < 0.8);
});

test('team momentum and lockdown combo add the documented bonuses', () => {
  assert.equal(teamMomentumBonus(0), 1);
  assert.ok(Math.abs(teamMomentumBonus(100) - 1.15) < 1e-9);
  assert.equal(lockdownComboMultiplier(0), 1);
  assert.equal(lockdownComboMultiplier(2), 1.5);
});

test('roster renumbers ids contiguously for every team size', () => {
  for (let n = 1; n <= 6; n++) {
    configureRoster(n);
    assert.equal(COMBAT_PROFILES.length, n * 2);
    COMBAT_PROFILES.forEach((p, i) => assert.equal(p.id, i));
    assert.ok(COMBAT_PROFILES.slice(0, n).every((p) => p.team === 'alpha'));
    assert.ok(COMBAT_PROFILES.slice(n).every((p) => p.team === 'bravo'));
    assert.equal(getSpawnSlotForUnit(n), 6); // first enemy uses the first bravo spawn slot
  }
  configureRoster(6);
});

test('map size runs from 880 m at 1v1 to the original 1320 m at 6v6', () => {
  assert.equal(worldSizeForTeamSize(1), 880);
  assert.equal(worldSizeForTeamSize(6), 1320);
});

test('station density keeps 12, 22 or all 30 stations', () => {
  assert.equal(generateTerrain(202607, 64, 1320, { stationDensity: 'few' }).stationPads.length, 12);
  assert.equal(generateTerrain(202607, 64, 1320, { stationDensity: 'mid' }).stationPads.length, 22);
  assert.equal(generateTerrain(202607, 64, 1320, { stationDensity: 'lots' }).stationPads.length, 30);
});

test('a team that is far behind leans toward flag rushes', () => {
  const plan = createTacticsState().alpha;
  let rush = 0;
  let seed = 1;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 400; i++) {
    const p = chooseTeamPosture(plan, 'alpha', [], undefined, { scores: { alpha: 10, bravo: 40 }, momentum: { alpha: 0, bravo: 0 } }, rand);
    if (p === 'flag_rush') rush++;
  }
  assert.ok(rush > 400 / 5, `flag rush picked ${rush} times`);
});
