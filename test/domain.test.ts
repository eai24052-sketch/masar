import test from 'node:test';
import assert from 'node:assert/strict';
import { LINES, STOPS, route } from '../src/domain.ts';

test('every line uses known stops', () => { for (const l of LINES) for (const s of l.stops) assert.ok(STOPS[s], s); });
test('a direct trip stays on one line', () => {
  const trip = route('north', 'south', {})!;
  assert.equal(trip.legs.length, 1);
  assert.deepEqual(trip.legs[0]!.stops, LINES[0]!.stops);
});
test('every pair of stops is connected', () => {
  for (const a of Object.keys(STOPS)) for (const b of Object.keys(STOPS)) if (a !== b) {
    const trip = route(a, b, {})!;
    assert.equal(trip.legs[0]!.stops[0], a);
    assert.equal(trip.legs.at(-1)!.stops.at(-1), b);
    assert.ok(trip.legs.every(l => l.stops.length > 1));
  }
});
test('a stopped line is avoided, or the trip is refused', () => {
  assert.ok(route('uni', 'market', { red: 'stopped' })!.legs.every(l => l.line !== 'red'));
  assert.equal(route('airport', 'expo', { green: 'stopped' }), null);
});
test('a delay makes the trip longer', () => assert.ok(route('north', 'south', { red: 'delayed' })!.minutes > route('north', 'south', {})!.minutes));
