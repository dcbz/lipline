const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array,DataView};vm.createContext(env);
for(const [f,e] of [['rider-human.js',''],['volume-wave.js','this.volume=VolumeWave'],['unified-wave.js','this.union=UnifiedWave'],['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase;this.heading=trimHeading']])vm.runInContext(fs.readFileSync(f,'utf8')+'\n'+e,env);
const data={kind:'union',frames:[0,2,4,6,7,8,9,10,12,16,24].map(i=>{const b=fs.readFileSync('wave-assets/union-'+String(i).padStart(2,'0')+'.bin');const mesh=env.union.decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)),fb=fs.readFileSync('wave-assets/floor-'+String(i).padStart(2,'0')+'.bin');mesh.floor=new Int16Array(fb.buffer.slice(fb.byteOffset,fb.byteOffset+fb.byteLength));const sb=fs.readFileSync('wave-assets/support-'+String(i).padStart(2,'0')+'.bin');mesh.support=new Int16Array(sb.buffer.slice(sb.byteOffset,sb.byteOffset+sb.byteLength));return mesh})};
function run(experimental){
let frames=0,dry=0,core=0,cone=0,mouth=0,blockedRun=0,longest=0,rayCount=0,clearRays=0;
for(const seed of [0,1,27]){
 const r=Line.startRide('wedge',0,seed),scene=new THREE.Scene(),w=env.water(scene,true,experimental?data:null),rig=env.rig(scene);
 if(experimental)env.union.bindRide(r,data);let prev=null,run=0;
 for(let i=0;i<720;i++){
  Line.step(r,{steer:r.phase==='ride'&&r.rideTime<.8?-.43:0},1/90);if(r.crash||r.ended)break;if(i%36||!r.inTube)continue;
  const yaw=env.heading(r),a=r.sea.sample(r.x,r.z),pitch=Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69;
  rig(r,pitch,-Math.atan(a.sx)*.55+r.railLoad*.53,yaw);w(r,r.t);
  const aspect=i%72?16/9:.66,c=env.chase(r,aspect,yaw,.4,w,prev,rig.anchors());prev=c;frames++;dry+=c.dry;core+=c.coreOccluded===0;cone+=c.coneClear;
  // Real geometry rays to an aperture 5 metres down the moving crest.
  const z=r.z+5,crest=r.sea.ridge(z);let n=0;
  for(const q of [1.8,2.45,3.1,3.75,4.4])for(const y of [.65,1.2,1.75,2.3]){
    rayCount++;const x=crest+q,p=new THREE.Vector3(x,r.sea.height(x,z)+y,-z);
    if(!w.rayBlocked(c.position,p,null,.09))n++;
  }
  clearRays+=n;mouth+=n>=6;run=n>=6?0:run+1;blockedRun+=n<6;longest=Math.max(longest,run);
 }
}
return {frames,dry,core,cone,mouth,clearRays,rayCount,blockedRun,longest};
}
const base=run(false),vol=run(true);console.log({base,vol});assert.equal(vol.dry,vol.frames);assert.ok(vol.core/vol.frames>.90&&vol.cone/vol.frames>.90);assert.ok(vol.mouth/vol.frames>.8&&vol.clearRays>=base.clearRays*.95);
