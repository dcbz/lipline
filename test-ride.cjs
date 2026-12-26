const assert = require('node:assert/strict');
const { spots, create, step } = require('./ride.js');

function ride(key, boost, doTrick) {
  const r = create(key);
  let height = 0,
    first = Infinity,
    rolled = false,
    lands = 0;
  const outward = new Set(),
    inward = new Set();
  while (r.t < r.spot.length) {
    const tap = doTrick && ((!r.air && r.ramp >= 0) || (r.air > 0.15 && !r.roll));
    const wasAir = r.air;
    step(r, { steer: 0, up: boost, boost, lip: tap }, 1 / 90);
    r.sections.forEach((s, i) => {
      if (s.strength > 0 && !s.reflected) outward.add(i);
      if (s.strength > 0 && s.reflected && outward.has(i)) inward.add(i);
    });
    if (r.ramp >= 0) first = Math.min(first, r.t);
    if (wasAir && !r.air) {
      assert.match(r.event, /INVERT/);
      lands++;
    }
    if (r.roll) rolled = true;
    assert.ok(Number.isFinite(r.points + r.x + r.z + r.surface + r.vy + r.height));
    height = Math.max(height, r.height);
    assert.ok(!r.crash);
  }
  assert.equal(inward.size, r.spot.peaks.length);
  if (doTrick) {
    assert.equal(lands, r.spot.peaks.length);
    assert.ok(rolled && height > 1);
  } else assert.equal(height, 0);
  return { first, score: r.points };
}
for (const key of Object.keys(spots)) {
  const rideLine = ride(key, false, true),
    fast = ride(key, true, true);
  assert.ok(fast.first < rideLine.first);
  assert.ok(ride(key, false, false).score < rideLine.score);
  console.log(key, 'first ramp', rideLine.first.toFixed(2), 's, boosted', fast.first.toFixed(2), 's');
}
const deep = create('slab');
for (let i = 0; i < 300; i++) step(deep, { steer: -1 }, 1 / 90);
assert.ok(deep.tube > 0 && deep.crash > 0);
const miss = create('right');
for (let i = 0; i < 300; i++) step(miss, { steer: 0, lip: i === 20 }, 1 / 90);
assert.equal(miss.launch, 0);
console.log('Rebounds, inverts, landings, missed ramp, tube and wipeout OK');
