const assert = require('node:assert/strict');
const { Ocean, WALL, N, DX } = require('./ocean');
// Repeat identical initial conditions with a reflecting and an absorbing edge.
const sea = new Ocean('wedge'),
  open = new Ocean('wedge', 0, false);
const sample = (s, x) => s.at(s.side.h, x, 42);
for (const s of [sea, open]) {
  s.advance(1.25);
  assert.ok(sample(s, 6) > 0.85);
  assert.ok(s.at(s.side.u, 6, 42) > 3);
  s.advance(1.25);
}
assert.ok(sample(sea, WALL) > 2.6 && sample(open, WALL) < 0.3);
for (let k = N - 1; k < sea.side.u.length - N; k += N) assert.equal(sea.side.u[k], 0);
sea.advance(1.25);
open.advance(1.25);
assert.ok(sample(sea, 6) > 1 && sea.at(sea.side.u, 6, 42) < -4);
sea.advance(1);
open.advance(1);
console.log('Sidewash height at x=0, z=42 after 4.73s', sample(sea, 0), sample(open, 0));
assert.ok(sample(sea, 0) > 1.45 && Math.abs(sample(open, 0)) < 0.12);
assert.ok(sea.sample(0, 42).rebound > 0.8 && open.sample(0, 42).rebound < 0.1);
const blank = new Ocean('right');
for (const layer of [blank.side, blank.main]) for (const a of Object.values(layer)) a.fill(0);
blank.advance(2);
assert.ok(blank.h.every((v) => v === 0));
for (const s of [sea, open]) {
  s.advance(9);
  assert.ok(s.h.every((v) => Number.isFinite(v) && Math.abs(v) < 12));
  assert.ok(s.depth.every((d) => Math.sqrt(2 * 9.81 * d) / 30 < DX));
}
console.log('Incident and reflected flux, absorbing edge, flat water and stability OK');
