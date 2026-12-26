const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
for(const [file,code] of [['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase']])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8')+'\n'+code+';',env);
let frames=0,assist=0,overlay=0,dryAssist=0,coreAssist=0,coneHits=0,wet=0,offscreen=0;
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
  assert.equal(occluded,c.obstructed,'all intersections are counted');
  assert.equal(pts.filter(p=>water.pointAir(p)&&water.rayBlocked(c.position,p)).length,c.visibleOccluded,'detect actual dry-rig obstruction');
  if(occluded)assist++;if(c.fallback)overlay++;if(c.visibleOccluded)dryAssist++;if(c.coreOccluded)coreAssist++;if(!c.coneClear)coneHits++;if(!c.dry)wet++;
  const camera=new THREE.PerspectiveCamera(c.fov,aspect,.035,600);camera.position.copy(c.position);camera.lookAt(c.target);camera.updateMatrixWorld(true);
  const core=[0,1,2,3,4,5,8,9,10,11,12,13].map(idx=>pts[idx]).filter(Boolean);if(core.some(p=>{let q=p.clone().project(camera);return Math.abs(q.x)>1.03||Math.abs(q.y)>1.03;}))offscreen++;
 }
}
console.log({frames,assist,overlay,dryAssist,coreAssist,coneHits,wet,offscreen});assert.ok(frames>120&&wet===0&&offscreen/frames<.06&&overlay<40&&dryAssist<25&&coreAssist<10&&coneHits<3,'adaptive framing and reduced overlay vs 84/175 baseline');

// Representative randomly seeded wedge rides, not just the canonical shape.
let seeded=0,seedWet=0,seedCore=0,seedCone=0,seedOverlay=0;
for(const seed of [1,27,88,1024]){
 const r=Line.create('wedge',0,seed),scene=new THREE.Scene(),water=env.water(scene,true),pose=env.rig(scene);
 let previous=null;
 for(let i=0;i<540;i++){
  const steer=r.air?0:i>=100&&i<152?-.85:i>=290&&i<328?.75:0;
  Line.step(r,{steer,lip:!r.air&&r.ramp>=0},1/90);if(r.crash)break;
  if(i%30)continue;
  const yaw=Math.atan2(r.vx,r.vz),a=r.sea.sample(r.x,r.z);
  const pitch=r.air?Math.atan2(r.vy,r.speed):Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69,bank=r.air?0:-Math.atan(a.sx)*.55+r.railLoad*.53;
  pose(r,pitch,bank,yaw);water(r,r.t);const anchors=pose.anchors();
  const c=env.chase(r,i%60===0?1.78:.66,yaw,1/3,water,previous,anchors);previous=c;
  seeded++;seedWet+=!c.dry;seedCore+=c.coreOccluded>0;seedCone+=!c.coneClear;seedOverlay+=c.fallback;
 }
}
console.log({seeded,seedWet,seedCore,seedCone,seedOverlay});
assert.ok(seeded>40&&seedWet===0&&seedCore/seeded<.15&&seedCone/seeded<.08,'seeded wedge camera remains physically clear');
