const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('./three.min.js'), Surf=require('./ocean'), Line=require('./ride');
const env={THREE,Surf,console};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/water.js','utf8')+'\nthis.water=buildWater;',env);
vm.runInContext(fs.readFileSync(__dirname+'/break.js','utf8')+'\nthis.chase=chooseChase;',env);
let oldBlocked=0,newBlocked=0,n=0,maxScreen=0,minScreen=1;
for(const key of ['wedge','slab','right']){
 const r=Line.create(key),scene=new THREE.Scene(),water=env.water(scene,true);
 let prev=null;
 for(let i=0;i<r.spot.length*90;i++){
   const steer=i>70&&i<120?-.7:i>300&&i<350?.6:0;
   Line.step(r,{steer},1/90);if(r.crash)break;
   if(i%18)continue;
   water(r,r.t);
   const yaw=Math.atan2(r.vx,r.vz), aspect=i%36===0?1.78:.65;
   const c=env.chase(r,aspect,yaw,.2,water,prev);prev=c;
   const oldBack=2.25+(aspect<1?.48:0),x=r.x+.76-Surf.clamp(yaw,-.8,.8)*.48,z=r.z-oldBack;
   let y=r.y+1.12;for(let k=0;k<8;k++){const f=k/8;y=Math.max(y,(r.sea.height(x+(r.x-x)*f,z+f*oldBack)+.14-(r.y+.21)*f)/(1-f));}
   y=Math.max(Math.min(y,r.y+2.27),r.sea.height(x,z)+.16);
   if(water.rayBlocked(new THREE.Vector3(x,y,-z),c.subject))oldBlocked++;
   if(c.blocked){newBlocked++;assert.ok(c.obstructed>0,"visibility assist flagged for occluded rider");}
   assert.ok(c.position.toArray().every(Number.isFinite));
   assert.ok(c.dry,'camera near-plane remains outside water');
   assert.ok(c.position.x<14.35,'camera remains outside rock wall');
   const cam=new THREE.PerspectiveCamera(c.fov|| (aspect<1?72:55),aspect,.035,600);cam.position.copy(c.position);cam.lookAt(c.target);cam.updateMatrixWorld(true);
   const projected=c.subject.clone().project(cam);assert.ok(Math.abs(projected.x)<.97&&projected.y>-.98&&projected.y<.6,'player stays framed');
   maxScreen=Math.max(maxScreen,projected.y);minScreen=Math.min(minScreen,projected.y);n++;
 }
}
console.log({frames:n,oldBlocked,newBlocked,minScreen,maxScreen});
assert.ok(n>100&&newBlocked/n<.65,'geometry-aware camera reduces occlusion');
// Additional portrait runs through actual air tricks, tubes and hard rail changes.
let extraFrames=0,wet=0,blocked=0,air=0,tube=0;
for(const [key,seed] of [['wedge',1],['wedge',2],['slab',1],['right',2]]){
 const r=Line.create(key,seed),water=env.water(new THREE.Scene(),true);let prev=null;
 for(let i=0;i<r.spot.length*90;i++){
  const steer=r.air?0:i>90&&i<128?-.85:i>315&&i<367?.82:0;
  const lip=(!r.air&&r.ramp>=0)||(r.air>.15&&!r.roll);
  Line.step(r,{steer,lip},1/90);if(r.crash)break;
  if(i%12)continue;
  water(r,r.t);const c=env.chase(r,.66,Math.atan2(r.vx,r.vz),.133,water,prev);prev=c;extraFrames++;
  if(!c.dry)wet++;if(c.blocked){blocked++;assert.ok(c.obstructed>0);}if(r.air)air++;if(r.inTube)tube++;
 }
}
console.log({extraFrames,wet,blocked,air,tube});
assert.ok(extraFrames>250&&air>40&&tube>10&&wet===0&&blocked/extraFrames<.65);
