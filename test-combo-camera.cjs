const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
for(const [file,code] of [['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase']])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8')+'\n'+code+';',env);
const {rampPilot}=require('./test-ramp-pilot.cjs');
let frames=0,wet=0,coreOff=0,coreBlocked=0;
for(const type of ['backflip','ars']){
 const r=Line.startRide('wedge',0,0),pilot=rampPilot(),scene=new THREE.Scene(),w=env.water(scene,true),pose=env.rig(scene);let launched=false,pressed=false,combo=false,start=0,prev=[null,null];
 for(let i=0;i<850;i++){
  const c={};
  if(!r.air&&!launched)pilot(r,c);
  if(r.air>.13&&!pressed){if(type==='backflip'){c.lip=true;c.back=true}else c.legsTap=true;pressed=true;start=r.air;}
  if(type==='ars'&&r.airTrick==='roll'&&!combo&&r.air>start+.17){c.lip=true;combo=true;}
  Line.step(r,c,1/90);if(r.air)launched=true;if(r.crash||r.ended)break;
  if(i%5)continue;
  const yaw=Math.atan2(r.vx,r.vz),a=r.sea.sample(r.x,r.z),pitch=r.air?Math.atan2(r.vy,r.speed):Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69,bank=r.air?0:-Math.atan(a.sx)*.55+r.railLoad*.53;
  pose(r,pitch,bank,yaw);if(!r.air&&!r.backflipRecovery)continue;
  if(!pressed)continue;w(r,r.t);const pts=pose.anchors();
  for(const [j,aspect] of [1.78,.66].entries()){
   const cam=env.chase(r,aspect,yaw,1/18,w,prev[j],pts);prev[j]=cam;
   const c=new THREE.PerspectiveCamera(cam.fov,aspect,.035,600);c.position.copy(cam.position);c.lookAt(cam.target);c.updateMatrixWorld(true);
   wet+=!cam.dry;coreBlocked+=cam.coreOccluded>0;
   const core=[0,1,2,3,8,9,10,13].map(k=>pts[k]).filter(Boolean);
   coreOff+=core.some(p=>{const q=p.clone().project(c);return Math.abs(q.x)>1.03||Math.abs(q.y)>1.03;});frames++;
  }
 }
}
console.log({frames,wet,coreOff,coreBlocked});assert.ok(frames>45&&wet===0&&coreOff/frames<.07&&coreBlocked/frames<.15,'new tricks keep camera dry and core framed');
