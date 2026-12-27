const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),assert=require('node:assert/strict'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride'),Foam=require('./cfd-foam');
const env={THREE,Surf,console,DataView,Uint8Array,Uint16Array,Uint32Array,Int16Array,Float32Array,TextDecoder};
vm.createContext(env);
for(const [f,e] of [['cfd-wave.js','this.cfd=CFDWave'],['cfd-water.js',''],['water.js','this.water=buildWater']])vm.runInContext(fs.readFileSync(f,'utf8')+'\n'+e,env);
const C=env.cfd,scale=Number(process.env.SCALE||2.2);C.configureScale(scale);
const buf=p=>{const b=zlib.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const d=C.decodeBundle(buf(process.argv[2]||'wave-assets/cfd/reef.cfd.gz'));d.swell=process.argv[2]?.includes('hollow')?'hollow':process.argv[2]?.includes('aframe')?'aframe':undefined;Foam.build(d);
const r=C.bindRide(Line.startRide('wedge'),d,{t:1.5,z:5,off:6});
const a=env.water(new THREE.Scene(),true,d);let t=performance.now();a(r,r.t);const fallbackMs=performance.now()-t;
const attrs=a.mesh.geometry.attributes,base={};
for(const k of ['position','normal','surf','flowUV','inner','ground','waterDepth','openPocket'])base[k]=attrs[k].array.slice();
const grid=r.sea.frame.foamMap.slice();
C.decodeLook(buf(process.argv[3]||'/tmp/reef-look-test.gz'),d);
assert.deepEqual(r.sea.frame.foamMap,grid,'baked actual foam field differs');
const b=env.water(new THREE.Scene(),true,d);t=performance.now();b(r,r.t);const bakedMs=performance.now()-t;
const limits={position:.000002,normal:.00001,surf:.008,flowUV:.001,inner:.003,ground:.003,waterDepth:.001,openPocket:.003},error={};
for(const [k,old] of Object.entries(base)){
 const n=b.mesh.geometry.attributes[k].array;assert.equal(n.length,old.length);
 let delta=0;for(let i=0;i<n.length;i++)delta=Math.max(delta,Math.abs(old[i]-n[i]));
 error[k]=delta;assert.ok(delta<=limits[k],k+' drift '+delta);
}
a.dispose();b.dispose();
console.log({fallbackMs,bakedMs,error});
