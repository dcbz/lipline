const assert = require('node:assert/strict');
const { spots, create, step } = require('./ride.js');

function ride(key, boost, doTrick) {
  const r = create(key);
  let height = 0,
    first = Infinity,
    rolled = false,
    lands = 0, wedgeLands=0, endLands=0, foam=0;
  while (r.t < r.spot.length || (r.air && r.t < r.spot.length + 2)) {
    const tap = doTrick && ((!r.air && r.ramp >= 0 && r.rampType==='closeout') || (r.air > 0.15 && !r.roll));
    const wasAir = r.air;
    step(r, { steer: 0, up: boost, boost, lip: tap }, 1 / 90);
    if (r.ramp >= 0) first = Math.min(first, r.t);
    if (wasAir && !r.air) {
      assert.match(r.event, /INVERT/);
      lands++;
      if(r.event.includes("CLOSEOUT"))endLands++;else wedgeLands++;
    }
    if (r.roll) rolled = true;
    assert.ok(Number.isFinite(r.points + r.x + r.z + r.surface + r.vy + r.height));
    if (!r.air) assert.equal(r.y, r.sea.height(r.x, r.z));
    height = Math.max(height, r.height);
    foam=Math.max(foam,r.closeout);
    assert.ok(!r.crash);
  }
  assert.ok(Number.isFinite(first));
  if (doTrick) {
    // A straight trim no longer launches from nearby reflected energy.
    // The separate ramp-contact test carves to the physical wedge ridge.
    assert.equal(wedgeLands,0,'neutral line waits for the terminal ramp');
    assert.equal(endLands,1,'one final closeout air');
    assert.ok(rolled && height > 2.6,'big final air');
    assert.ok(foam>.85, 'ride ends in foam');
  } else assert.equal(height, 0);
  return { first, score: r.points, height, wedgeLands, endLands, foam };
}
for (const key of Object.keys(spots)) {
  const rideLine = ride(key, false, true),
    fast = ride(key, true, true);
  assert.ok(fast.score !== rideLine.score);
  assert.ok(ride(key, false, false).score < rideLine.score);
  console.log(key, 'first ramp', rideLine.first.toFixed(2), 's, boosted', fast.first.toFixed(2), 's; peak air',rideLine.height.toFixed(2),'m; closeout',rideLine.endLands);
}
const deep = create('slab');
for (let i = 0; i < 300; i++) step(deep, { steer: -1 }, 1 / 90);
assert.ok(deep.tube > 0 && deep.crash > 0);
const miss = create('right');
for (let i = 0; i < 300; i++) step(miss, { steer: 0, lip: i === 20 }, 1 / 90);
assert.equal(miss.launch, 0);
console.log('Rebounds, inverts, landings, missed ramp, tube and wipeout OK');
