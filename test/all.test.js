import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeIsOpen } from '../hours.js';
import * as demo from '../public/demo.js';
import { findOptions, goHome, MIN } from '../public/planner.js';
import { toStore } from '../store-format.js';
import { normalise } from '../transit.js';

const [origin, home] = demo.places;
const run = (iso, extra = {}) => findOptions({ origin, home, depart: Date.parse(iso), shopMin: 20, stores: demo.stores, plan: demo.plan, isOpen: demo.isOpen, ...extra });

test('ranks by arrival home and builds a gap-free journey', async () => {
  for (let m = 0; m < 30; m += 3) {
    const r = await run(`2026-12-29T17:${String(m).padStart(2, '0')}:00+01:00`);
    assert.ok(r.options.length >= 3);
    assert.deepEqual(r.options.map(o => o.end), r.options.map(o => o.end).sort((a, b) => a - b));
    for (const o of r.options) {
      assert.equal(o.leave - o.arrive, 20 * MIN);
      o.steps.reduce((a, b) => (assert.ok(b.start >= a.end, 'steps overlap'), assert.equal(b.type === 'shop' ? b.to : b.from, a.to), b));
      assert.equal(o.steps.at(-1).end, o.end);
      assert.equal(o.steps.at(-1).to, home.name);
    }
  }
});
test('shortlist contains the true best shop', async () => {
  for (let m = 0; m < 30; m++) {
    const t = `2026-12-29T17:${String(m).padStart(2, '0')}:00+01:00`;
    assert.equal((await run(t, { limit: 3 })).options[0].end, (await run(t, { limit: 99 })).options[0].end);
  }
});
test('Sunday: nothing is offered', async () => {
  const r = await run('2026-12-27T17:00:00+01:00');
  assert.equal(r.options.length, 0);
  assert.ok(r.closed > 0);
});
test('done early: a later departure is listed only if it arrives later', async () => {
  const depart = Date.parse('2026-12-29T17:35:00+01:00');
  const list = await goHome({ from: demo.stores[2], home, depart, plan: demo.plan });
  assert.ok(list.length >= 1);
  assert.ok(list[0].start >= depart);
  const all = await demo.plan(demo.stores[2], home, depart);
  assert.equal(list[0].end, Math.min(...all.map(j => j.end)));
  list.reduce((a, b) => (assert.ok(b.end > a.end && b.start > a.start), b));
});
test('no journey found', async () => assert.equal((await run('2026-12-29T17:00:00+01:00', { plan: async () => [] })).baseline, null));

test('opening hours: evening, Sunday, regional holidays', () => {
  const s = { lat: 48.1, lon: 11.5, hours: 'Mo-Sa 07:00-20:00; PH off' };
  const at = (state, iso, min = 20) => makeIsOpen(state)(s, Date.parse(iso), Date.parse(iso) + min * MIN);
  assert.equal(at('Bayern', '2026-12-29T18:00:00+01:00'), true);
  assert.equal(at('Bayern', '2026-12-29T19:50:00+01:00'), false);
  assert.equal(at('Bayern', '2026-12-27T12:00:00+01:00'), false);
  assert.equal(at('Bayern', '2027-01-06T12:00:00+01:00'), false); // Epiphany: Bavaria
  assert.equal(at('Berlin', '2027-01-06T12:00:00+01:00'), true);
  assert.equal(makeIsOpen('Berlin')({ ...s, hours: undefined }, 0, 1), null);
});
test('maps MOTIS and OpenStreetMap records', () => {
  const T = '2026-12-29T16:00:00Z', P = { lat: 52, lon: 13 };
  const j = normalise({ startTime: T, endTime: T, legs: [{ mode: 'BUS', displayName: 'M41', startTime: T, endTime: T, from: { name: 'START', ...P }, to: { name: 'END', ...P },
    intermediateStops: [{ name: 'A', ...P, arrival: T }, { name: 'B', ...P, arrival: T, cancelled: true }] }] }, { name: 'Work' }, { name: 'Home' });
  assert.equal(j.legs[0].from.name + j.legs[0].to.name, 'WorkHome');
  assert.deepEqual(j.legs[0].stops.map(s => s.name), ['A']);
  assert.equal(toStore({ type: 'way', id: 5, center: P, tags: { brand: 'Aldi Süd' } }).brand, 'ALDI');
  assert.equal(toStore({ type: 'node', id: 5, ...P, tags: {} }), null);
});
