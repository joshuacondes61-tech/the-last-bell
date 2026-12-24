import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCESS_CARDS, GENERATOR_FUSES, canRestorePower, canUnlockExit, isNearGroundInteraction, atEmergencyExit } from '../src/game/missionRules.ts';

test('generator requires all cards, both fuses, and solved circuit', () => {
  const items = new Set([...ACCESS_CARDS, ...GENERATOR_FUSES]);
  assert.equal(canRestorePower(items, false), false);
  assert.equal(canRestorePower(items, true), true);
  for (const item of items) {
    const incomplete = new Set(items);
    incomplete.delete(item);
    assert.equal(canRestorePower(incomplete, true), false);
  }
});
test('exit requires backup power, both breakers and exit key', () => {
  const items = new Set(['item_exit_key']);
  const both = new Set(['breakerNorth','breakerEast']);
  assert.equal(canUnlockExit(items, true, both), true);
  assert.equal(canUnlockExit(items, false, both), false);
  assert.equal(canUnlockExit(items, true, new Set(['breakerNorth'])), false);
  assert.equal(canUnlockExit(new Set(), true, both), false);
});
test('interactions require nearby ground floor position', () => {
  const target = { x: 5, z: 6 };
  assert.equal(isNearGroundInteraction({ x: 5, y: 0, z: 6 }, target, 2), true);
  assert.equal(isNearGroundInteraction({ x: 5, y: 4.6, z: 6 }, target, 2), false);
  assert.equal(isNearGroundInteraction({ x: 10, y: 0, z: 6 }, target, 2), false);
});
test('escape is restricted to the north gate', () => {
  assert.equal(atEmergencyExit({x: 0, y: 0, z: 24}), true);
  assert.equal(atEmergencyExit({x: 0, y: 0, z: 42}), false);
  assert.equal(atEmergencyExit({x: 20, y: 0, z: 24}), false);
  assert.equal(atEmergencyExit({x: 0, y: 4.6, z: 24}), false);
  assert.equal(atEmergencyExit({x: 0, y: 0, z: 22}), false);
});
