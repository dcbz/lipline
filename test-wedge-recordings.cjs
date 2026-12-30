const assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib'),CFD=require('./cfd-wave');global.Surf=require('./ocean');
let seed=0x3f26;const rng=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32;
for(const ids of [['aframe'],['aframe','aframe-1035'],['aframe','aframe-1035','aframe-107'],['aframe-hi','aframe-107','aframe-1035'],['aframe-multi','aframe-sidewash','aframe-hi']]){
 const rotation=CFD.makeRotation(ids,rng);let current=ids[0],counts=Object.fromEntries(ids.map(x=>[x,0]));for(let i=0;i<600;i++){const n=rotation.next(current);assert.ok(ids.includes(n));if(ids.length>1)assert.notEqual(n,current);counts[n]++;current=n;}assert.ok(Object.values(counts).every(x=>Math.abs(x-600/ids.length)<=2));console.log(ids,counts);
}
assert.throws(()=>CFD.makeRotation([]));assert.throws(()=>CFD.makeRotation(['reef']));
const read=p=>{const b=zlib.gunzipSync(fs.readFileSync(p));return CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));};
const base=read('wave-assets/cfd/aframe.cfd.gz'),alt=read('wave-assets/cfd/aframe-1035.cfd.gz');assert.deepEqual(base.wall,alt.wall);assert.notDeepEqual(base.frames.map(f=>f.peak),alt.frames.map(f=>f.peak),'variant may not simply relabel the baseline geometry');
const wide=read('wave-assets/cfd/aframe-107.cfd.gz');assert.deepEqual(wide.wall,base.wall);assert.notDeepEqual(wide.frames.map(f=>f.peak),base.frames.map(f=>f.peak));assert.notDeepEqual(wide.frames.map(f=>f.peak),alt.frames.map(f=>f.peak));assert.ok(new CFD.RecordedOcean(wide).rampGuide,'wide guide fingerprint');
const hi=read('wave-assets/cfd/aframe-hi.cfd.gz');assert.deepEqual(hi.wall,base.wall);assert.notDeepEqual(hi.frames.map(f=>f.peak),wide.frames.map(f=>f.peak));assert.ok(new CFD.RecordedOcean(hi).rampGuide);
assert.ok(new CFD.RecordedOcean(base).rampGuide,'base guide fingerprint');assert.ok(new CFD.RecordedOcean(alt).rampGuide,'variant guide fingerprint');
alt.spawn={...alt.spawn,off:alt.spawn.off+.01};assert.equal(new CFD.RecordedOcean(alt).rampGuide,null,'mismatched physical guide must be rejected');
console.log('same wedge wall, genuinely different recorded geometry, fingerprint-checked independent guides');

const multi=read('wave-assets/cfd/aframe-multi.cfd.gz'),sidewash=read('wave-assets/cfd/aframe-sidewash.cfd.gz');assert.deepEqual(multi.wall,sidewash.wall);assert.notDeepEqual(multi.frames.map(f=>f.peak),sidewash.frames.map(f=>f.peak));assert.ok(multi.sectionRunout&&multi.rampControl.wideLanding);assert.equal(new CFD.RecordedOcean(multi).rampGuide,null);console.log('Multi-section: distinct measured geometry at same wedge, no scripted steering guide');
