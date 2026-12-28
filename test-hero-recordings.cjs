const fs=require('node:fs'),zlib=require('node:zlib'),assert=require('node:assert/strict'),T=require('./swell-transition');global.Surf=require('./ocean');const C=require('./cfd-wave');
assert.equal(T.defaultRecording,'aframe-hi');assert.equal(T.fallbackRecording,'aframe-107');
assert.deepEqual(T.rotationIds,['aframe-hi','aframe-hero','aframe-107','aframe-1035']);
let seed=0x3f26;const rng=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32;
const rotation=C.makeRotation(T.rotationIds,rng),count=Object.fromEntries(T.rotationIds.map(x=>[x,0]));
let current=T.defaultRecording;for(let i=0;i<600;i++){const next=rotation.next(current);assert.notEqual(next,current);assert.ok(T.rotationIds.includes(next));count[next]++;current=next;}
assert.ok(Object.values(count).every(n=>Math.abs(n-150)<=2),JSON.stringify(count));
const read=stem=>{const b=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/'+stem+'.cfd.gz'));return C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));};
const a=read('aframe-hi'),b=read('aframe-hero');
assert.deepEqual(a.wall,b.wall);assert.notDeepEqual(a.frames.map(f=>f.peak),b.frames.map(f=>f.peak));
const ocean=new C.RecordedOcean(b);assert.ok(ocean.rampGuide&&ocean.bufferedRampGuide);
b.bufferedRampGuide={...b.bufferedRampGuide,spawn:{...b.bufferedRampGuide.spawn,off:b.bufferedRampGuide.spawn.off+.01}};
assert.equal(new C.RecordedOcean(b).bufferedRampGuide,null,'alternate route fingerprint must validate its actual entry');assert.ok(new C.RecordedOcean(b).rampGuide);
console.log('Four genuine swells, no repeats, original default unchanged, independently fingerprinted routes.',count);
