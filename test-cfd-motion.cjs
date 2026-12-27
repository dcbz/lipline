const assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib');
const CFD=require('./cfd-wave');global.Surf=require('./ocean');CFD.configureScale(1.9);
const read=p=>{const b=z.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
const D=CFD.decodeBundle(read('wave-assets/cfd/bank.cfd.gz'));
CFD.decodeMotion(read('wave-assets/cfd/bank-motion.gz'),D);
let max=0,active=0;
for(const f of D.frames){
  assert.equal(f.motionPrev.length,f.n*3);assert.equal(f.motionNext.length,f.n*3);
  for(let k=0;k<f.n*3;k+=3)for(const a of [f.motionPrev,f.motionNext]){const m=Math.hypot(a[k],a[k+1],a[k+2]);max=Math.max(max,m);if(m>5)active++;}
}
assert.ok(max<=232&&active>10000);
assert.ok(D.frames[0].motionPrev.every(x=>x===0));
assert.ok(D.frames.at(-1).motionNext.every(x=>x===0));
console.log({frames:D.frames.length,maximumMidframeDisplacementWorld:max*.001*CFD.scale*.5,movingVertices:active});
