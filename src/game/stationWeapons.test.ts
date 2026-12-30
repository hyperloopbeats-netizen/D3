import assert from 'node:assert/strict';
import test from 'node:test';
import { SUPER_ROCKET_DIRECT_DAMAGE, computeDirectionalArmorMultiplier } from './combat';
import {
  STATION_WEAPONS,
  getSiegeStandoff,
  getStationHeatPerVolley,
  getStationPowerScale,
  getStationTargetCount,
  getStationWeaponRange,
  type StationWeaponClass,
} from './stationWeapons';
import { chooseSiegeStation, steerAroundStations } from './tactics';
import type { StationSnapshot } from './types';
import { MAX_WEAPONS_MULTIPLIER, computeWeaponsMagnifier } from './weaponsMagnifier';
import { createInitialStationLevels } from './combat';

const REAR = computeDirectionalArmorMultiplier(-1, 0).mult;

test('no station volley can destroy a healthy buggy, even at max level from behind', () => {
  for (const cls of Object.keys(STATION_WEAPONS) as StationWeaponClass[]) {
    const w = STATION_WEAPONS[cls];
    const volley = w.damage * w.projectiles * getStationPowerScale(10) * REAR;
    assert.ok(volley < 400, `${cls} volley deals ${volley}`);
  }
});

test('stations overheat under sustained fire, later at higher levels', () => {
  const secondsToOverheat = (level: number) =>
    STATION_WEAPONS.autocannon.cooldownSec / getStationHeatPerVolley('power_guns', level);
  assert.ok(secondsToOverheat(1) > 5 && secondsToOverheat(1) < 8);
  assert.ok(secondsToOverheat(10) > secondsToOverheat(1));
  assert.deepEqual([1, 4, 8].map(getStationTargetCount), [1, 2, 3]);
});

test('siege standoff exploits each weapon weakness', () => {
  assert.ok(getSiegeStandoff('power_super_rail', 5) < STATION_WEAPONS.rail.minRange);
  assert.ok(getSiegeStandoff('power_speed', 10) > getStationWeaponRange('power_speed', 10));
});

const station = (id: number, over: Partial<StationSnapshot>): StationSnapshot => ({
  id, name: `S${id}`, type: 'power_guns', x: 0, z: 0, radius: 24, ready: true, cooldownPct: 0,
  owner: 'bravo', captureProgress: 0, contested: false, turretLevel: 1,
  structureHp: 1000, maxStructureHp: 1000, ...over,
});

test('siege squads pick weak enemy stations and never friendly ones', () => {
  const picked = chooseSiegeStation('alpha', 0, 0, [
    station(0, { x: 50, owner: 'alpha' }),
    station(1, { x: 100, turretLevel: 9 }),
    station(2, { x: 120, turretLevel: 1 }),
  ]);
  assert.equal(picked?.id, 2);
});

test('routes bend around enemy guns but not friendly ones', () => {
  const enemy = steerAroundStations('alpha', 0, 0, 0, 200, [station(0, { x: 5, z: 60 })], null);
  const friendly = steerAroundStations('alpha', 0, 0, 0, 200, [station(0, { x: 5, z: 60, owner: 'alpha' })], null);
  assert.ok(enemy.x < -10);
  assert.deepEqual(friendly, { x: 0, z: 200 });
});

test('unupgraded allies add a small bonus and the multiplier stays under its cap', () => {
  const none = createInitialStationLevels();
  assert.ok(computeWeaponsMagnifier(none, [none]).multiplier < 1.25);
  const maxed = createInitialStationLevels();
  for (const k of Object.keys(maxed) as Array<keyof typeof maxed>) maxed[k] = 10;
  assert.ok(computeWeaponsMagnifier(maxed, [maxed, maxed, maxed]).multiplier <= MAX_WEAPONS_MULTIPLIER);
});

test('a super rocket only destroys a full-health buggy from the front or rear', () => {
  assert.ok(SUPER_ROCKET_DIRECT_DAMAGE * computeDirectionalArmorMultiplier(1, 0).mult >= 400);
  assert.ok(SUPER_ROCKET_DIRECT_DAMAGE * computeDirectionalArmorMultiplier(0, 1).mult < 400);
});
