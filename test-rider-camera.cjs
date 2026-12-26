const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
for(const [file,code] of [['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase']])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8')+'\n'+code+';',env);
let frames=0,assist=0,wet=0,offscreen=0;
for(const [key,seed] of [['wedge',0],['slab',1],['right',2]]){
 const r=Line.create(key,seed),scene=new THREE.Scene(),water=env.water(scene,true),pose=env.rig(scene);let prev=null;
 for(let i=0;i<r.spot.length*90;i++){
  const steer=r.air?0:i>90&&i<128?-.85:i>315&&i<367?.82:0;
  const lip=(!r.air&&r.ramp>=0)||(r.air>.15&&!r.roll);
  Line.step(r,{steer,lip},1/90);if(r.crash)break;if(i%18)continue;
  const yaw=Math.atan2(r.vx,r.vz),a=r.sea.sample(r.x,r.z),pitch=r.air?Math.atan2(r.vy,r.speed):Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69,bank=r.air?0:-Math.atan(a.sx)*.55+r.railLoad*.53;
  pose(r,pitch,bank,yaw);water(r,r.t);
  const pts=pose.anchors(),aspect=i%36===0?1.78:.66,c=env.chase(r,aspect,yaw,.2,water,prev,pts);prev=c;frames++;
  const occluded=pts.filter(p=>water.rayBlocked(c.position,p)).length;
  assert.equal(occluded,c.obstructed,'full-rig occlusion is detected for visibility fallback');
  if(occluded)assist++;if(!c.dry)wet++;
  const camera=new THREE.PerspectiveCamera(c.fov,aspect,.035,600);camera.position.copy(c.position);camera.lookAt(c.target);camera.updateMatrixWorld(true);
  const core=[0,1,2,3,4,5,8,9,10,11,12,13].map(idx=>pts[idx]).filter(Boolean);if(core.some(p=>{let q=p.clone().project(camera);return Math.abs(q.x)>1.03||Math.abs(q.y)>1.03;}))offscreen++;
 }
}
console.log({frames,assist,wet,offscreen});assert.ok(frames>120&&wet===0&&offscreen/frames<.06);
