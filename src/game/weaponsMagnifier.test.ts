import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialStationLevels } from './combat';
import {
  computeDoomColorLevels,
  computeSuperstructureSiegeDamage,
  computeWeaponsMagnifier,
} from './weaponsMagnifier';

test('computeDoomColorLevels maps 19 stations into 6 color-coded 0..10 mastery levels', () => {
  const levels = createInitialStationLevels();
  const empty = computeDoomColorLevels(levels);
  assert.equal(empty.crimson, 0);
  assert.equal(empty.solar, 0);

  levels.power_guns = 5;
  levels.power_rocket = 6;
  levels.upgrade = 4;
  levels.power_reload = 4;
  const partial = computeDoomColorLevels(levels);
  assert.equal(partial.crimson, 10);
  assert.ok(partial.solar >= 4 && partial.solar <= 10);
  assert.equal(partial.cyan, 0);
});

test('computeWeaponsMagnifier scales exponentially when 2+ teammates combine skills', () => {
  const p1 = createInitialStationLevels();
  p1.power_guns = 4;
  p1.power_rocket = 3;
  p1.upgrade = 4;
  p1.power_reload = 2;

  const solo = computeWeaponsMagnifier(p1, []);
  assert.equal(solo.linkedCount, 1);
  assert.equal(solo.tier, 'SOLO');

  const ally1 = createInitialStationLevels();
  ally1.power_proximity = 5;
  ally1.power_multishot = 4;
  ally1.power_shield = 4;
  ally1.power_speed = 4;

  const dual = computeWeaponsMagnifier(p1, [ally1]);
  assert.equal(dual.linkedCount, 2);
  assert.ok(dual.multiplier > solo.multiplier * 1.35);
  assert.ok(dual.blendedSkills.length >= 3);

  const triad = computeWeaponsMagnifier(p1, [ally1, ally1]);
  assert.equal(triad.linkedCount, 3);
  assert.ok(triad.multiplier > dual.multiplier);
  assert.equal(triad.prismaticDoomActive, true);
});

test('computeSuperstructureSiegeDamage blocks solo hits and breaches with 2+ allies', () => {
  const soloHit = computeSuperstructureSiegeDamage(100, 1, 2.5);
  assert.equal(soloHit.shieldedSolo, true);
  assert.ok(Math.abs(soloHit.finalDamage - 12) < 0.001);

  const teamHit = computeSuperstructureSiegeDamage(100, 3, 2.5);
  assert.equal(teamHit.shieldedSolo, false);
  assert.ok(teamHit.finalDamage > 200);
});
