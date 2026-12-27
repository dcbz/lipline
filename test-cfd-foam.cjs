const assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib');global.Surf=require('./ocean');const CFD=require('./cfd-wave'),Foam=require('./cfd-foam');
const b=z.gunzipSync(fs.readFileSync('wave-assets/cfd/bank.cfd.gz'));const D=CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
Foam.build(D);
let peak=0,first=-1,last=0;for(const f of D.frames){assert.equal(f.foamMap.length,f.velocity.nx*f.velocity.nz);const amount=f.foamMap.reduce((s,x)=>s+x,0)/255;peak=Math.max(peak,amount);if(amount>1&&first<0)first=f.time;last=amount;}
assert.equal(D.frames[0].foamMap.reduce((a,b)=>a+b,0),0);assert.ok(first>=.35,'Foam first appears during measured overturning');assert.ok(peak>20,'Breaking impact injects foam');assert.ok(last>1&&last<peak,'Foam persists then decays');
console.log({frames:D.frames.length,firstImpactFoam:first,peakCellEquivalent:peak,lastCellEquivalent:last});
