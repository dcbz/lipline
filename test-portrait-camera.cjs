const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Float32Array,Uint8Array,Int16Array,Uint16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
for(const [file,code] of [['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase']])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8')+'\n'+code,env);
let frames=0,wet=0,coreOff=0,tubeFrames=0,tubeOff=0,extent=0;
const aspect=390/844;
for(const seed of [0,1,27]){
 const r=Line.startRide('wedge',0,seed),scene=new THREE.Scene(),w=env.water(scene,true),rig=env.rig(scene);let prev=null;
 for(let i=0;i<570;i++){
  Line.step(r,{steer:r.phase==='ride'&&r.rideTime<.8?-.43:0},1/90);
  if(r.crash||r.ended)break;
  if(i%15)continue;
  const yaw=Math.atan2(r.vx,r.vz),a=r.sea.sample(r.x,r.z);
  rig(r,Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69,-Math.atan(a.sx)*.55+r.railLoad*.53,yaw);w(r,r.t);
  const pts=rig.anchors(),c=env.chase(r,aspect,yaw,1/6,w,prev,pts);prev=c;
  const camera=new THREE.PerspectiveCamera(c.fov,aspect,.035,600);camera.position.copy(c.position);camera.lookAt(c.target);camera.updateMatrixWorld(true);
  const core=[0,1,2,3,4,5,8,9,10,11,12,13].map(k=>pts[k]).filter(Boolean);
  const e=Math.max(...core.map(p=>{const v=p.clone().project(camera);return Math.max(Math.abs(v.x),Math.abs(v.y));}));
  frames++;wet+=!c.dry;coreOff+=e>1.02;extent=Math.max(extent,e);
  if(r.inTube){tubeFrames++;tubeOff+=e>1.02;}
 }
}
console.log({frames,wet,coreOff,tubeFrames,tubeOff,extent});
assert.ok(frames>75&&wet===0&&coreOff/frames<.08&&tubeFrames>35&&tubeOff/tubeFrames<.07,'phone-width body and board framing remains readable');
