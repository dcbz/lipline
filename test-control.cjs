const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { create, step, spots, clamp } = require('./ride.js');

const offset = r => r.x - r.sea.ridge(r.z);
function run(key, seed, steer) {
  const r = create(key, seed);
  let before, after, maxY = 0, maxRise = 0, previousY = r.y, maxJump = 0, ridge = r.sea.ridge(0);
  for (let i = 0; i < r.spot.length * 90; i++) {
    if (i === 180) before = offset(r);
    if (i === 257) after = offset(r);
    step(r, { steer: i >= 180 && i < 239 ? steer : 0 }, 1 / 90);
    assert.ok(!r.crash, key + ' neutral/moderate rail pulse should finish');
    assert.ok(Number.isFinite(r.x + r.y + r.z + r.vx + r.speed));
    if (i % 45 === 0) for (let j = 0; j < r.sea.h.length; j += 4) maxY = Math.max(maxY, Math.abs(r.sea.h[j]));
    maxRise = Math.max(maxRise, Math.abs(r.y - previousY) * 90);
    maxJump = Math.max(maxJump, Math.abs(r.sea.ridge(r.z) - ridge));
    previousY = r.y; ridge = r.sea.ridge(r.z);
  }
  assert.ok(maxY < 4.8, key + ' excessive elevation ' + maxY);
  assert.ok(maxJump < 2, key + ' ridge jumped ' + maxJump);
  return { delta: after - before, maxY, maxRise, maxJump };
}
for (const key of Object.keys(spots)) {
  const n = run(key, 0, 0), l = run(key, 0, -0.65), r = run(key, 0, 0.65);
  assert.ok(Math.abs(n.delta) < 0.55, key + ' neutral drift ' + n.delta);
  assert.ok(l.delta < -0.55 && r.delta > 0.55, key + ' rail not reversible');
  console.log(key, 'left/neutral/right offsets', [l,n,r].map(x=>x.delta.toFixed(2)), 'max elevation', n.maxY.toFixed(2));
}
for (const key of Object.keys(spots)) for (const seed of [1, 2]) run(key, seed, 0);

// Execute the actual UI controls mapper under a tiny DOM-independent harness.
const raw = fs.readFileSync(__dirname+'/heat.js', 'utf8');
const body = raw.slice(raw.indexOf('function controls()'),raw.indexOf('function hud('));
const env = { keys:new Set(), input:{}, tg:{active:true,x:0,y:1}, mouse:0,mouseAt:-1000,
  go:false,lip:false,lipPointer:-1,legs:false,legsTap:false,Line:{clamp},performance:{now:()=>0} };
vm.createContext(env); vm.runInContext(body+'\nthis.map=controls;',env);
env.map(); assert.equal(env.input.back,true);assert.equal(env.input.dive,false);
env.tg.y=0;env.tg.x=0.03;env.map();assert.equal(env.input.steer,0);
env.tg.x=0.75;env.map();assert.ok(env.input.steer>0.6);
env.tg.x=0;env.go=true;env.map();assert.equal(env.input.boost,true);assert.equal(env.input.downFace,false);
env.go=false;env.legs=true;env.legsTap=true;env.map();assert.equal(env.input.legs,true);assert.equal(env.input.legsTap,true);
env.legs=false;env.legsTap=false;env.keys.add('KeyF');env.map();assert.equal(env.input.legs,true);
env.keys.delete('KeyF');env.map();assert.equal(env.input.legs,false);
env.keys.add('KeyE');env.map();assert.equal(env.input.lipHeld,true);assert.equal(env.input.lip,false,'hold distinct from edge');
env.keys.delete('KeyE');env.map();assert.equal(env.input.lipHeld,false);
env.lipPointer=22;env.lip=true;env.map();assert.equal(env.input.lipHeld,true);assert.equal(env.input.lip,true);
env.lip=false;env.map();assert.equal(env.input.lipHeld,true,'touch hold survives consumed edge');
env.lipPointer=-1;env.map();assert.equal(env.input.lipHeld,false);
console.log('Steering, release, seed stability, real touch/keyboard hold mapping OK');
