const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};
vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
for(const [file,code] of [['water.js','this.water=buildWater;this.section=makePlungingSection;this.impact=lipImpact'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase;this.heading=trimHeading']])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8')+'\n'+code,env);
let count=0,aligned=0,dry=0,clear=0,visible=0,frontPowers=[],rearPowers=[],centres=[];
for(const seed of [0,1,27,88]){
 const r=Line.startRide('wedge',0,seed),scene=new THREE.Scene(),water=env.water(scene,true),rig=env.rig(scene);
 let prev=null;
 for(let i=0;i<630;i++){
  Line.step(r,{steer:r.phase==='ride'&&r.rideTime<.8?-.43:0},1/90);
  if(r.crash||r.ended)break;if(i%24||!r.inTube)continue;
  const world=Math.atan2(r.vx,r.vz),yaw=env.heading(r),tan=Math.atan2((r.sea.ridge(r.z+.8)-r.sea.ridge(r.z-.8))/1.6,1);
  const d=(x,y)=>Math.abs(Math.atan2(Math.sin(x-y),Math.cos(x-y)));
  aligned+=d(yaw,tan)<d(world,tan)+1e-9;count++;
  assert.ok(d(yaw,world)<.8);
  const a=r.sea.sample(r.x,r.z),pitch=Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69;
  rig(r,pitch,-Math.atan(a.sx*Math.cos(yaw)-a.sz*Math.sin(yaw))*.55+r.railLoad*.53,yaw);
  water(r,r.t);const pts=rig.anchors(),aspect=i%48?16/9:.66,c=env.chase(r,aspect,yaw,.26,water,prev,pts);prev=c;
  dry+=c.dry;clear+=c.coreOccluded===0;
  const cam=new THREE.PerspectiveCamera(c.fov,aspect,.035,600);cam.position.copy(c.position);cam.lookAt(c.target);cam.updateMatrixWorld(true);
  visible+=pts.slice(0,6).every(p=>{const q=p.clone().project(cam);return Math.abs(q.x)<1.01&&Math.abs(q.y)<1.01;});
  for(const dz of [-7,-4,0,4,7]){
   const z=r.z+dz,s=env.section(r.sea,z,r.t),p=env.impact(r.sea,s,z);
   assert.ok(p.hitX>p.tip.x&&Math.abs(p.hitY-r.sea.height(p.hitX,z)-.1)<1e-6);
   if(dz<=-4)rearPowers.push(p.power);else if(dz>=4)frontPowers.push(p.power);
   const ramp=r.sea.launchRamp(s.cx+6.35,z);if(ramp.side>.6)centres.push(ramp.peak);
  }
 }
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
assert.ok(count>35&&aligned===count&&dry===count&&clear/count>.90&&visible/count>.95,'crest-relative trim keeps head/torso visible through seeded barrels');
assert.ok(mean(rearPowers)>mean(frontPowers)*2,'whitewater grows behind the running mouth, not in front of the rider');
assert.ok(Math.max(...centres)-Math.min(...centres)>.17,'outer ramp peak follows the real reflected packet rather than a fixed extruded ridge');
const neutral=Line.create('wedge');neutral.inTube=true;neutral.air=1;assert.equal(env.heading(neutral),Math.atan2(neutral.vx,neutral.vz));
neutral.air=0;neutral.surfaceSpinning=true;assert.equal(env.heading(neutral),Math.atan2(neutral.vx,neutral.vz));
console.log({count,aligned,dry,clear,visible,rearImpact:mean(rearPowers),frontImpact:mean(frontPowers),rampPeakMin:Math.min(...centres),rampPeakMax:Math.max(...centres)});
