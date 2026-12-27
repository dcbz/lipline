const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib');global.Surf=require('./ocean');const C=require('./cfd-wave');
C.configureScale(2.4);const b=zlib.gunzipSync(fs.readFileSync(process.env.PACKED||__dirname+'/wave-assets/cfd/aframe.cfd.gz')),d=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));assert.equal(d.meshUnitMM,2);
let max=-Infinity,min=Infinity;
for(const f of d.frames){assert.ok(f.p instanceof Int32Array);for(let i=2;i<f.p.length;i+=3){max=Math.max(max,f.p[i]);min=Math.min(min,f.p[i]);}}
assert.ok(max>43000&&max<43500&&min>-6000,'extended downline mesh must not wrap at 32.767m');
const sea=new C.RecordedOcean(d);
let points=0,worst=0;
for(let t=0;t<d.frames.length;t+=5){sea.time=d.frames[t].time*C.timeScale;sea.frame=d.frames[t];for(const z of [34,38,42])for(const x of [-9,-4,0,4]){const a=sea.height(C.worldX(x),C.worldZ(z)),b=C.field(d,d.frames[t],C.worldX(x),C.worldZ(z),d.frames[t].support);assert.ok(Number.isFinite(a)&&Math.abs(a-b)<.32);worst=Math.max(worst,Math.abs(a-b));points++;}}
console.log({max,min,points,worst});
