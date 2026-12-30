import assert from 'node:assert/strict';
import test from 'node:test';
import type { AiRivalState } from './ai';
import type { CombatUnit } from './combat';
import { findRepairPad, getShieldPosition, planFlagDuties } from './tactics';
import { generateTerrain } from './terrain';
import type { CtfSnapshot, StationSnapshot, TeamId } from './types';

const teamOf = (id: number): TeamId => (id < 6 ? 'alpha' : 'bravo');
const makeUnits = (positions: Array<[number, number]>) =>
  positions.map(([posX, posZ], id) => ({
    profile: { id, team: teamOf(id) }, alive: true, hp: 400, maxHp: 400,
    vehicle: { posX, posZ, velX: 0, velZ: 0, yaw: 0 },
  })) as unknown as CombatUnit[];
const asRivals = (units: CombatUnit[]) =>
  units.slice(1).map((u) => ({ id: u.profile.id, team: u.profile.team, role: 'roam', vehicle: u.vehicle })) as unknown as AiRivalState[];

test('a flag carrier gets two shields and is chased by at most three enemies', () => {
  const units = makeUnits(Array.from({ length: 12 }, (_, i): [number, number] => [i * 10, 0]));
  const ctf = {
    alphaFieldFlag: { state: 'home', carrierId: null },
    bravoFieldFlag: { state: 'carried', carrierId: 1 },
  } as unknown as CtfSnapshot;
  const { shields, interceptors } = planFlagDuties(asRivals(units), units, ctf, new Set([2]));
  assert.deepEqual([...shields.keys()], [3, 4], 'nearest allies not following player orders');
  assert.deepEqual([...interceptors].sort(), [6, 7, 8]);
});

test('shields drive between the carrier and the nearest threat', () => {
  const units = makeUnits(Array.from({ length: 12 }, (_, i): [number, number] => (i === 1 ? [0, 0] : i === 6 ? [0, 60] : [900, 900])));
  assert.ok(getShieldPosition(units[1], 'alpha', units, 0).z > 8);
});

test('repair pads held by the enemy are never used', () => {
  const pad = { id: 0, type: 'heal', x: 10, z: 0, owner: 'bravo' } as StationSnapshot;
  assert.equal(findRepairPad('alpha', 0, 0, 100, [pad]), null);
  assert.equal(findRepairPad('bravo', 0, 0, 100, [pad])?.id, 0);
});

test('both halves of the map get the same number of key weapon stations', () => {
  const pads = generateTerrain(202607, 196, 1320).stationPads;
  for (const type of ['power_guns', 'power_rocket', 'power_shield', 'upgrade', 'heal']) {
    const z = pads.filter((p) => p.type === type && Math.abs(p.z) > 40).map((p) => Math.sign(p.z));
    const net = z.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(net) <= 1, `${type} is uneven: ${net}`);
  }
  for (const type of ['power_super_rail', 'power_super_nova']) {
    assert.ok(Math.abs(pads.find((p) => p.type === type)!.z) < 40, `${type} should be on the middle line`);
  }
});
