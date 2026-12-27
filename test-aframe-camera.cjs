const fs=require('fs'),vm=require('vm'),assert=require('assert'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,DataView,Uint8Array,Int8Array,Uint16Array,Uint32Array,Int16Array,Float32Array,TextDecoder};
vm.createContext(env);
for(const [f,e] of [['rider-human.js',''],['cfd-wave.js','this.cfd=CFDWave'],['cfd-water.js',''],['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase;this.heading=trimHeading']])vm.runInContext(fs.readFileSync(f,'utf8')+'\n'+e,env);
env.cfd.configureScale(Number(process.env.SCALE||2.4));
const b=require('zlib').gunzipSync(fs.readFileSync(process.env.PACKED||'wave-assets/cfd/aframe.cfd.gz')),data=env.cfd.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
data.swell='aframe';
for(const [path,method] of [['wave-assets/cfd/aframe-look.gz','decodeLook'],['wave-assets/cfd/aframe-motion.gz','decodeMotion'],['wave-assets/cfd/aframe-normals.gz','decodeNormals']]){
 const b=require('zlib').gunzipSync(fs.readFileSync(path));env.cfd[method](b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),data);
}
let stats={frames:0,dry:0,core:0,cone:0,mouth:0,ground:0,maxGroundDelta:0,maxXJump:0,launches:0,landings:0,maxLaunchDelta:0};
for(const [t,z,off] of !process.env.PACKED||process.env.AUTO?[[Number(process.env.T||data.spawn?.t||.65),Number(process.env.Z||data.spawn?.z||7),Number(process.env.OFF||data.spawn?.off||9)]]:process.env.HOLLOW?[[Number(process.env.T||.65),Number(process.env.Z||7),Number(process.env.OFF||9)]]:process.env.REEF?[[.05,-3,7]]:process.env.PEAK?[[.30,-1,7]]:data.bounds[3]>11?[[.15,2,6]]:[[.66,-1.5,6.5]]){
 for(const mode of ['neutral','escape']){
  const r=Line.startRide('wedge',0,1);env.cfd.bindRide(r,data,{t,z,off});let prev=null,air=false,priorX=r.x,posePitch=0,poseBank=0,poseYaw=0;const scene=new THREE.Scene(),w=env.water(scene,true,data),rig=env.rig(scene);
  for(let i=0;i<(!process.env.PACKED||process.env.HOLLOW||process.env.REEF?950:520);i++){
   const c={up:false,steer:0};
   if(r.phase==='ride'&&mode==='escape'){const t=r.rideTime;const escape=!process.env.PACKED||process.env.HOLLOW?Number(process.env.ESCAPE||data.validationRoute?.escape||.8):process.env.REEF?3.9:.8,climb=!process.env.PACKED||process.env.HOLLOW?Number(process.env.CLIMB||data.validationRoute?.climb||1.15):process.env.REEF?4.4:1.3;c.up=t>=escape;c.boost=c.up;c.downFace=t>=escape&&t<climb;c.back=t>=climb;c.lipHeld=t>=climb;}
   Line.step(r,c,1/90);
   stats.maxXJump=Math.max(stats.maxXJump,Math.abs(r.x-priorX));priorX=r.x;
   if(r.air&&!air){air=true;stats.launches++;const d=r.launchDiagnostics;assert.ok(d.frame!==undefined&&d.contactRise>2.65&&d.aperture<.6&&Math.abs(d.height-d.priorY)<.35);
    w(r,r.t);const heights=[];w.rayBlocked(new THREE.Vector3(d.x,-8,-d.z),new THREE.Vector3(d.x,12,-d.z),heights,.001);heights.sort((a,b)=>a-b);
    if(heights.length){const delta=Math.abs(heights[0]-d.height);stats.maxLaunchDelta=Math.max(stats.maxLaunchDelta,delta);console.log('launch',mode,t,z,off,'delta',delta.toFixed(3),'rise',d.rise,'frame',d.frame);}
   }
   if(air&&!r.air){stats.landings+=!r.crash;break;}
   if(r.crash||r.ended)break;
   if(i%3||r.crash||r.air)continue;
   let yaw=env.heading(r);
   if(process.env.EASED){
   // Use the same eased pitch, bank and heading as BreakView.draw; the
   // measured deck and limbs (not abstract rider position) must be visible.
   const turn=env.heading(r),a=r.sea.sample(r.x,r.z),ease=i===0?1:1-Math.exp(-6.8/30),slash=Math.sin(r.bank*Math.PI*2)*(r.vx<0?-1:1),facing=turn+(r.surfaceAngle||0);
   const slope=a.sz*Math.cos(facing)+a.sx*Math.sin(facing),crossSlope=a.sx*Math.cos(facing)-a.sz*Math.sin(facing);
   posePitch+=(Math.atan(slope)*.69-posePitch)*ease;poseBank+=(-Math.atan(crossSlope)*.55+(r.railLoad??r.lean)*.53+slash*.42-(r.bottomDrive||0)*.28-poseBank)*ease;
   const targetYaw=turn+slash*.55-(r.bottomDrive||0)*.27;poseYaw+=Math.atan2(Math.sin(targetYaw-poseYaw),Math.cos(targetYaw-poseYaw))*ease;
   yaw=poseYaw;
   rig(r,posePitch,poseBank,yaw);
   }else{
     const a=r.sea.sample(r.x,r.z),pitch=Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69;
     rig(r,pitch,-Math.atan(a.sx)*.55+r.railLoad*.53,yaw);
   }
   w(r,r.t);
   const aspect=Number(process.env.ASPECT||.462),cam=env.chase(r,aspect,yaw,1/30,w,prev,rig.anchors());
   if(prev){const delta=cam.offset.distanceTo(prev.offset),angle=cam.target.clone().sub(cam.position).normalize().angleTo(prev.target.clone().sub(prev.position).normalize())*180/Math.PI,fov=Math.abs(cam.fov-prev.fov);stats.jump=Math.max(stats.jump||0,delta);stats.angle=Math.max(stats.angle||0,angle);stats.fov=Math.max(stats.fov||0,fov);stats.sumJump=(stats.sumJump||0)+delta;stats.sumAngle=(stats.sumAngle||0)+angle;stats.big=(stats.big||0)+(r.phase==='ride'&&(delta>.4||angle>8||fov>5));if(mode==='neutral'&&r.phase!=='wash'){stats.neutralJump=Math.max(stats.neutralJump||0,delta);stats.neutralAngle=Math.max(stats.neutralAngle||0,angle);stats.neutralFov=Math.max(stats.neutralFov||0,fov);stats.neutralBig=(stats.neutralBig||0)+(delta>.4||angle>8||fov>5);}if(delta>.5||angle>10)console.log('camera jump',mode,r.rideTime.toFixed(2),delta.toFixed(2),angle.toFixed(1),fov.toFixed(1),cam.dry,cam.coreOccluded);}
   const fr=new THREE.PerspectiveCamera(cam.fov,aspect,.035,600);fr.position.copy(cam.position);fr.lookAt(cam.target);fr.updateMatrixWorld(true);
   const pts=rig.anchors().map(q=>q.clone().project(fr));
   const safe=pts.every(p=>Math.abs(p.x)<.95&&p.y>-.94&&p.y<.94);
   const body=pts.filter((_,j)=>j<14);
   stats.framed=(stats.framed||0)+safe;
   stats.bodyFramed=(stats.bodyFramed||0)+body.every(p=>Math.abs(p.x)<.95&&p.y>-.94&&p.y<.94);
   stats.maxX=Math.max(stats.maxX||0,...pts.map(p=>Math.abs(p.x)));
   stats.minY=Math.min(stats.minY||0,...pts.map(p=>p.y));
   const back=cam.offset.clone().normalize(),head=new THREE.Vector3(Math.sin(yaw),0,-Math.cos(yaw));
   stats.behind=(stats.behind||0)+(back.clone().dot(head)<-.65);
   stats.tubeCount=(stats.tubeCount||0)+(r.inTube?1:0);
   if(r.phase==='ride'){
     const lo=Math.min(...pts.map(p=>p.x)),hi=Math.max(...pts.map(p=>p.x)),ly=Math.min(...pts.map(p=>p.y)),hy=Math.max(...pts.map(p=>p.y));
     const extent=Math.max((hi-lo)*aspect,hy-ly)/2;
     const axis=cam.offset.clone();axis.y=0;axis.normalize();
     const ahead=cam.ahead.clone().project(fr);
     stats.compN=(stats.compN||0)+1;stats.cover=(stats.cover||0)+extent;
     stats.chase=(stats.chase||0)+(-axis.dot(head));stats.centerY=(stats.centerY||0)+(hy+ly)/2;
     stats.apertureX=(stats.apertureX||0)+Math.abs(ahead.x);
     if(mode==='neutral'){stats.neutralComp=(stats.neutralComp||0)+1;stats.neutralCover=(stats.neutralCover||0)+extent;stats.neutralChase=(stats.neutralChase||0)-axis.dot(head);}
   }
   if(r.phase!=='wash'){stats.surfFrames=(stats.surfFrames||0)+1;stats.surfCore=(stats.surfCore||0)+(cam.coreOccluded===0);}
   prev=cam;stats.frames++;stats.dry+=cam.dry;stats.core+=cam.coreOccluded===0;stats.cone+=cam.coneClear;
   if(r.inTube){stats.mouth+=!w.rayBlocked(cam.position,cam.ahead);}
   if(!r.air&&r.z>14&&r.z<65&&r.x>-13&&r.x<8){const hits=[];w.rayBlocked(new THREE.Vector3(r.x,-8,-r.z),new THREE.Vector3(r.x,12,-r.z),hits,.001);if(hits.length){hits.sort((a,b)=>a-b);stats.ground++;stats.maxGroundDelta=Math.max(stats.maxGroundDelta,Math.abs(hits[0]-r.sea.height(r.x,r.z)));}}
  }
 }
}
console.log(stats); console.log('Composition', {coverage:stats.cover/stats.compN,alignment:stats.chase/stats.compN,centerY:stats.centerY/stats.compN,apertureX:stats.apertureX/stats.compN,neutralCoverage:stats.neutralCover/stats.neutralComp,neutralAlignment:stats.neutralChase/stats.neutralComp});
assert.equal(stats.framed,stats.frames,'rig/fin anchors cropped');
assert.equal(stats.surfCore,stats.surfFrames,'rider obscured before actual foam runout');
// Whitewater intentionally engulfs the board at the terminal closeout.
// The lens and full model must stay framed even when the water itself
// occludes the rider. Treat that phase transition separately from an
// unexpected mid-ride camera relocation.
assert.ok(stats.big<=1,'more than one safety relocation during armed approach');
assert.equal(stats.cone,stats.frames,'optical cone blocked');
assert.ok(stats.neutralBig===0,'neutral camera changed abruptly '+JSON.stringify(stats));
assert.ok(stats.dry===stats.frames,'camera entered water');
assert.ok(stats.neutralFov===0,'neutral zoom jumped');

// Composition guard: the full rider should occupy a meaningful fraction of
// the view, and the camera should trail the rider rather than sit side-on.
if(!process.env.PACKED){
 const portrait=Number(process.env.ASPECT||.462)<1;
 assert.ok(stats.cover/stats.compN>(portrait?.183:.24),'rider is too distant');
 assert.ok(stats.chase/stats.compN>.70,'camera is too far side-on');
}
