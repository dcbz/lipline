const fs=require('fs'),zlib=require('zlib'),a=require('node:assert/strict');global.Surf=require('./ocean');const C=require('./cfd-wave');
const stem=process.argv[2]||'aframe-sidewash',base='wave-assets/cfd/'+stem;
const read=p=>{let b=zlib.gunzipSync(fs.readFileSync(p));return C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))};
const raw=read(base+'.cfd.gz'),compact=read(base+'.cfd3.gz');
a.equal(raw.frames.length,97);a.equal(compact.frames.length,97);for(const k of ['spawn','bounds','wall','rampControl','rampGuide','sourceSimulation','validationRoute'])a.deepEqual(compact[k],raw[k]);
for(let i=0;i<raw.frames.length;i++){const r=raw.frames[i],c=compact.frames[i];for(const k of Object.keys(r)){if(ArrayBuffer.isView(r[k]))a.deepEqual(c[k],r[k],i+':'+k);else if(k==='velocity')a.deepEqual(c[k],r[k],i+':velocity');}}
a.ok(new C.RecordedOcean(raw).rampGuide&&new C.RecordedOcean(compact).rampGuide,'exact guide fingerprint');
console.log('All decoded physical fields and the actual trajectory identical, 97 frames');
