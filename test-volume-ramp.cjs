const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride'),{rampPilot}=require('./test-ramp-pilot.cjs');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array,DataView};vm.createContext(env);
for(const [f,e] of [['volume-wave.js','this.volume=VolumeWave'],['water.js','this.water=buildWater']])vm.runInContext(fs.readFileSync(f,'utf8')+'\n'+e,env);
const data=Array.from({length:13},(_,i)=>{const b=fs.readFileSync('wave-assets/shell-'+String(i).padStart(2,'0')+'.bin');return env.volume.decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))});
let checked=0,maxDelta=0;
for(const seed of [0,1,8,27,88,1024]){
 const r=Line.startRide('wedge',0,seed),pilot=rampPilot(),scene=new THREE.Scene(),w=env.water(scene,true,data);
 for(let i=0;i<1500;i++){
  const last={x:r.x,z:r.z,y:r.y,air:r.air};
  Line.step(r,pilot(r,{}),1/90);
  if(!last.air&&r.air){
   w(r,r.t);const floor=r.sea.height(r.x,r.z),hits=[];
   w.rayBlocked(new THREE.Vector3(r.x,floor-2,-r.z),new THREE.Vector3(r.x,floor+6,-r.z),hits,.008);
   const delta=Math.min(...hits.map(v=>Math.abs(v-floor)));maxDelta=Math.max(maxDelta,delta);
   assert.ok(delta<.35,'the actual rendered ramp intersects the physical launch floor');
   assert.ok(r.launchDiagnostics.rise>=2.8&&Math.abs(r.launchDiagnostics.height-r.launchDiagnostics.priorY)<.35);
   checked++;console.log(seed,{delta,foot:floor,launch:r.launch,hits});break;
  }
  if(r.ended||r.crash)break;
 }
}
assert.equal(checked,6);console.log({checked,maxDelta});
