const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
for(const [file,code] of [['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase']])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8')+'\n'+code+';',env);
let frames=0,wet=0,off=0,coreOff=0,max=0;
for(const seed of [0,1,27]){
 const r=Line.create('wedge',0,seed),scene=new THREE.Scene(),water=env.water(scene,true),pose=env.rig(scene);let launched=false,prev=[null,null];
 for(let i=0;i<450;i++){
  const steer=r.air?0:i>=30&&i<62?.68:i>=62&&i<165?-1:0;
  const lip=(!launched&&i>=110&&r.lipContact)||(r.air>.15&&!r.roll);
  Line.step(r,{steer,lip},1/90);if(r.crash)break;if(r.air)launched=true;else if(launched)break;
  if(i%3)continue;
  const yaw=Math.atan2(r.vx,r.vz),a=r.sea.sample(r.x,r.z),pitch=r.air?Math.atan2(r.vy,r.speed):Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69,bank=r.air?0:-Math.atan(a.sx)*.55+r.railLoad*.53;
  pose(r,pitch,bank,yaw);
  if(r.airTrick!=='invert'||r.airStyle<.45)continue;
  water(r,r.t);const pts=pose.anchors();
  for(const [j,aspect] of [1.78,.66].entries()){
   const c=env.chase(r,aspect,yaw,1/30,water,prev[j],pts);prev[j]=c;
   const camera=new THREE.PerspectiveCamera(c.fov,aspect,.035,600);camera.position.copy(c.position);camera.lookAt(c.target);camera.updateMatrixWorld(true);
   let val=0;for(const k of [0,2,3,13,17,18]){const p=pts[k].clone().project(camera);const n=Math.max(Math.abs(p.x),Math.abs(p.y));val=Math.max(n,val);if(k<17&&n>1.0)coreOff++;}
   max=Math.max(max,val);off+=val>1.03;wet+=!c.dry;frames++;
  }
 }
}
console.log({frames,wet,off,coreOff,max});assert.ok(frames>20&&wet===0&&coreOff===0&&off/frames<.1,'camera frames the extended aerial and fin tips');
