const fs=require('fs'),vm=require('vm'),z=require('zlib'),assert=require('node:assert/strict'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,DataView,Int8Array,Uint8Array,Uint16Array,Uint32Array,Int16Array,Float32Array,TextDecoder};vm.createContext(env);
for(const [f,e] of [['cfd-wave.js','this.C=CFDWave'],['cfd-water.js',''],['water.js','this.water=buildWater']])vm.runInContext(fs.readFileSync(f,'utf8')+'\n'+e,env);
env.C.configureScale(2.4);
const read=p=>{const b=z.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
const d=env.C.decodeBundle(read('wave-assets/cfd/aframe.cfd.gz'));d.swell='aframe';
env.C.decodeLook(read('wave-assets/cfd/aframe-look.gz'),d);env.C.decodeMotion(read('wave-assets/cfd/aframe-motion.gz'),d);env.C.decodeNormals(read('wave-assets/cfd/aframe-normals.gz'),d);
for(const f of d.frames)assert.equal(f.normals.length,f.n*3);
const r=env.C.bindRide(Line.startRide('wedge'),d),w=env.water(new THREE.Scene(),true,d);
let geo=null,max=0,frames=0;
for(let i=0;i<500&&!r.ended&&!r.crash;i++){
 Line.step(r,{steer:0},1/90);if(i%30)continue;w(r,r.t);
 const g=w.mesh.geometry;assert.ok(!geo||geo===g,'stream the same WebGL buffers across frames');geo=g;
 const f=r.sea.frame;assert.equal(g.drawRange.count,f.ix.length);assert.ok(g.attributes.normal.normalized);
 const cmp=new THREE.BufferGeometry();cmp.setAttribute('position',new THREE.BufferAttribute(g.attributes.position.array.slice(0,f.n*3),3));cmp.setIndex(new THREE.BufferAttribute(g.index.array.slice(0,f.ix.length),1));cmp.computeVertexNormals();
 for(let j=0;j<f.n*3;j++)max=Math.max(max,Math.abs(cmp.attributes.normal.array[j]-g.attributes.normal.array[j]/127));
 frames++;
 cmp.dispose();
}
assert.ok(frames>10&&max<.012,JSON.stringify({frames,max}));console.log({frames,max});
