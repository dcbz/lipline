const assert=require('node:assert/strict'),fs=require('fs'),z=require('zlib'),vm=require('vm');
const THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride'),Foam=require('./cfd-foam');
const env={THREE,Surf,console,DataView,Uint8Array,Uint16Array,Uint32Array,Int16Array,Int8Array,Float32Array,TextDecoder};
vm.createContext(env);
for(const [file,expose] of [['cfd-wave.js','this.C=CFDWave'],[process.argv[2]||'cfd-water.js',''],['water.js','this.water=buildWater']])
 vm.runInContext(fs.readFileSync(file,'utf8')+'\n'+expose,env);
const C=env.C;C.configureScale(2.4);
const read=p=>{const b=z.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
for(const stem of ['aframe-multi','aframe-hi','aframe-sidewash']){
 const base='wave-assets/cfd/'+stem,d=C.decodeBundle(read(base+'.cfd.gz'));d.swell='aframe';
 C.decodeLook(read(base+'-look.gz'),d);C.decodeMotion(read(base+'-motion.gz'),d);C.decodeNormals(read(base+'-normals.gz'),d);Foam.build(d);
 const f=d.frames[20],support=f.support.slice(),aperture=f.aperture.slice(),positions=f.p.slice(),r=C.bindRide(Line.startRide('wedge'),d,{t:f.time,z:5,off:6});
 for(const mobile of [true,false]){
  const scene=new THREE.Scene(),draw=env.water(scene,mobile,d),shader=draw.mesh.material.fragmentShader;
  assert.equal((shader.match(/float normalThickness=/g)||[]).length,1,'exactly one thickness calculation');
  assert.match(shader,/normalThickness=thickness\*mix\(1\.,max\(\.28,abs\(raw\.y\)\),sheet\)/);
  assert.match(shader,/vec3 axis=mix\(vec3\(\.82,\.84,1\.22\),vec3\(\.56,\.67,2\.45\),smoothstep\(\.12,\.72,vInner\)\)/);
  assert.match(shader,/vec3 transmission=exp\(-extinction\*sunPath\)/);
  assert.match(shader,/vec3 inScatter=\(scatter\/extinction\)\*\(1\.-transmission\)/);
  const vertex=draw.mesh.material.vertexShader;
  assert.match(vertex,/wrinkleGain=contactFade\*lensFade\*depthFade\*edgeFade/);
  assert.match(vertex,/p\+=baseN\*wrinkle/);
  const amps=vertex.match(/float a1=([.\d]+),a2=([.\d]+),a3=([.\d]+);/).slice(1).map(Number);
  assert.ok(amps.reduce((a,b)=>a+b,0)<=.05,'bounded 5cm geometric displacement');
  assert.match(vertex,/smoothstep\(1\.25,3\.2,length\(p-rider\)\)/);
  assert.match(vertex,/smoothstep\(1\.0,2\.4,length\(p-cameraPosition\)\)/);
  draw(r,r.t);const a=draw.mesh.geometry.attributes;
  assert.ok(a.waterDepth.count>0&&a.openPocket.count===a.waterDepth.count);
  assert.deepEqual(f.support,support);assert.deepEqual(f.aperture,aperture);
  assert.deepEqual(f.p,positions);
  draw.dispose();
 }
 console.log(stem,'actual optical material assembled for mobile and desktop; CFD contact unchanged');
}
