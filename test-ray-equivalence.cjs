const fs=require('fs'),vm=require('vm'),assert=require('assert'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,DataView,Uint8Array,Uint16Array,Uint32Array,Int16Array,Float32Array,TextDecoder};vm.createContext(env);
for(const [file,e] of [['cfd-wave.js','this.C=CFDWave'],['cfd-water.js',''],['water.js','this.make=buildWater;']])vm.runInContext(fs.readFileSync(file,'utf8')+'\n'+e,env);
env.C.configureScale(2.4);const b=require('zlib').gunzipSync(fs.readFileSync('wave-assets/cfd/aframe.cfd.gz')),d=env.C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell='aframe';
const r=env.C.bindRide(Line.startRide('wedge'),d);

const read=p=>{const b=require('zlib').gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
env.C.decodeLook(read('wave-assets/cfd/aframe-look.gz'),d);env.C.decodeMotion(read('wave-assets/cfd/aframe-motion.gz'),d);env.C.decodeNormals(read('wave-assets/cfd/aframe-normals.gz'),d);
env.data=d;vm.runInContext('this.new=make(new THREE.Scene(),true,data);',env);
const ray=new THREE.Ray(),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),P=new THREE.Vector3();
function brute(from,to,geometry,margin=.008){
 const dir=to.clone().sub(from),len=dir.length();ray.origin.copy(from);ray.direction.copy(dir).normalize();
 const p=geometry.attributes.position.array,ix=geometry.index.array,limit=(len-margin)*(len-margin),hits=[];
 const lo=Math.min(from.y,to.y)-.0001,hi=Math.max(from.y,to.y)+.0001;
 for(let j=0;j<geometry.drawRange.count;j+=3){const a=ix[j]*3,b=ix[j+1]*3,c=ix[j+2]*3;
 if(Math.max(p[a+1],p[b+1],p[c+1])<lo||Math.min(p[a+1],p[b+1],p[c+1])>hi)continue;
 A.set(p[a],p[a+1],p[a+2]);B.set(p[b],p[b+1],p[b+2]);C.set(p[c],p[c+1],p[c+2]);if(ray.intersectTriangle(A,B,C,false,P)&&from.distanceToSquared(P)<limit)hits.push(P.y);
 }return hits;
}
let seed=153217,queries=0;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),V=(x,y,z)=>new THREE.Vector3(x,y,z);
for(let i=0;i<620&&!r.ended&&!r.crash;i++){
 Line.step(r,{steer:0},1/90);
 if(i%30)continue;
 env.new(r,r.t);
 for(let j=0;j<60;j++){
   const x=r.x+(rand()-.5)*18,z=-r.z+(rand()-.5)*22,y=r.y+(rand()-.5)*10;
   const a=V(x,y,z),b=j%4===0?V(x,y+14,z):V(x+(rand()-.5)*14,y+(rand()-.5)*10,z+(rand()-.5)*14);
   const aa=brute(a,b,env.new.mesh.geometry),bb=[];
   const hit=env.new.rayBlocked(a,b,undefined,.008);assert.equal(hit,aa.length>0,JSON.stringify({i,j,a,b}));
   env.new.rayBlocked(a,b,bb,.008);aa.sort((a,b)=>a-b);bb.sort((a,b)=>a-b);
   assert.ok(aa.length===bb.length&&aa.every((x,i)=>Math.abs(x-bb[i])<1e-5),JSON.stringify({i,j,a,b,aa,bb}));
   queries++;
 }
}
console.log({queries});
