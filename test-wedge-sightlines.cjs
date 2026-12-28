const fs=require('fs'),vm=require('vm'),assert=require('assert'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,DataView,Uint8Array,Int8Array,Uint16Array,Uint32Array,Int16Array,Float32Array,TextDecoder};
vm.createContext(env);
for(const [f,e] of [['rider-human.js',''],['cfd-wave.js','this.cfd=CFDWave'],['cfd-water.js',''],['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase;this.heading=trimHeading']])vm.runInContext(fs.readFileSync(f,'utf8')+'\n'+e,env);
env.cfd.configureScale(Number(process.env.SCALE||2.4));
const stem=process.env.STEM||'aframe-hero';
const b=require('zlib').gunzipSync(fs.readFileSync('wave-assets/cfd/'+stem+'.cfd.gz')),data=env.cfd.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
data.swell='aframe';if(process.env.HERO_SIGHT==='1')data.rampControl={...data.rampControl,heroSightCamera:1};
for(const [path,method] of [['wave-assets/cfd/'+stem+'-look.gz','decodeLook'],['wave-assets/cfd/'+stem+'-motion.gz','decodeMotion'],['wave-assets/cfd/'+stem+'-normals.gz','decodeNormals']]){
 const b=require('zlib').gunzipSync(fs.readFileSync(path));env.cfd[method](b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),data);
}
let stats={frames:0,dry:0,core:0,cone:0,mouth:0,ground:0,maxGroundDelta:0,maxXJump:0,launches:0,landings:0,maxLaunchDelta:0};
for(const [t,z,off] of [[Number(process.env.T||data.spawn?.t||.65),Number(process.env.Z||data.spawn?.z||7),Number(process.env.OFF||data.spawn?.off||9)]]){
 for(const mode of ['neutral','escape']){
  const r=Line.startRide('wedge',0,1);env.cfd.bindRide(r,data,{t,z,off});if(process.env.PARTIAL)r.sea.disableRampGuide=true;
  const visibility={mode,tubeEligible:0,tubeVisible:0,throughEligible:0,throughVisible:0,rampEligible:0,rampVisible:0,rampFirst:null,launchTime:null,rampSamples:[],frameRecords:[]};stats[mode]=visibility;let prev=null,air=false,openAt=0,priorX=r.x,posePitch=0,poseBank=0,poseYaw=0;const scene=new THREE.Scene(),w=env.water(scene,true,data),rig=env.rig(scene);
  for(let i=0;i<1200;i++){
   const c={up:false,steer:0};
   if(r.phase==='ride'&&mode==='escape'){
     const t=r.rideTime,route=data.touchRoute;
     const q=t-(route?.start??.2);if(r.openShoulder&&!openAt)openAt=t;
     const go=!!route?.go&&q>=0;
     if(go){c.up=true;c.boost=true;}
     if(q>=0&&q<(route?.n??(stem==='aframe-1035'?2:3))*.75){
       const down=q%.75<.35;c.up=down||go;c.railAnalog=down?.5:-.9;c.downFace=down;c.back=!down;
     }else if(openAt&&t>=openAt+(route?.delay??(stem==='aframe-1035'?.25:.35))){c.railAnalog=-.9;c.back=true;c.lipHeld=true;}
   }
   Line.step(r,c,1/90);
   stats.maxXJump=Math.max(stats.maxXJump,Math.abs(r.x-priorX));priorX=r.x;
   if(r.air&&!air){air=true;visibility.launchTime=r.rideTime;stats.launches++;const d=r.launchDiagnostics;if(!process.env.PARTIAL)assert.ok(d.frame!==undefined&&d.contactRise>2.1&&d.aperture<.65&&Math.abs(d.height-d.priorY)<.35);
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
   if(prev){const delta=cam.offset.distanceTo(prev.offset),angle=cam.target.clone().sub(cam.position).normalize().angleTo(prev.target.clone().sub(prev.position).normalize())*180/Math.PI,fov=Math.abs(cam.fov-prev.fov);stats.jump=Math.max(stats.jump||0,delta);stats.angle=Math.max(stats.angle||0,angle);stats.fov=Math.max(stats.fov||0,fov);stats.sumJump=(stats.sumJump||0)+delta;stats.sumAngle=(stats.sumAngle||0)+angle;stats.big=(stats.big||0)+(r.phase==='ride'&&(delta>.4||angle>8||fov>5));if(mode==='neutral'&&r.phase!=='wash'){stats.neutralJump=Math.max(stats.neutralJump||0,delta);stats.neutralAngle=Math.max(stats.neutralAngle||0,angle);stats.neutralFov=Math.max(stats.neutralFov||0,fov);stats.neutralBig=(stats.neutralBig||0)+(delta>.4||angle>8||fov>5);}if(delta>.40||angle>8)console.log('camera jump',mode,r.rideTime.toFixed(2),delta.toFixed(2),angle.toFixed(1),fov.toFixed(1),cam.dry,cam.coreOccluded);}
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
   // Sightline through the actual curved pocket. A fixed ahead point is
   // not adequate because the barrel bends independently of rider yaw.
   const onScreen=p=>{const u=p.clone().project(fr);return u.z<1&&Math.abs(u.x)<.94&&Math.abs(u.y)<.94&&!w.rayBlocked(cam.position,p,null,.045);};
   if(r.phase==='ride'&&r.inTube){
     let elig=0,visible=0,farElig=0,farVis=0;
     for(const lead of [2.1,3.15,4.3,5.5,7.0,8.5]){
       const z=r.z+lead,p=w.pocketAt(z),h=p.roof-p.floor;
       if(p.width<1.45||h<1.35||!r.sea.forwardOpenAt(p.x,z))continue;
       let valid=0,seen=0;
       for(const u of [-.25,0,.25])for(const v of [.32,.48,.64]){
         const q=new THREE.Vector3(p.x+p.width*u,p.floor+h*v,-z);
         if(!w.pointAir(q))continue;
         valid++;seen+=onScreen(q);
       }
       if(valid<3)continue;
       elig++;visible+=seen>=2;
       if(lead>=4.3){farElig++;farVis+=seen>=2;}
     }
     if(elig){visibility.tubeEligible++;visibility.tubeVisible+=visible>0;}
     if(farElig){visibility.throughEligible++;visibility.throughVisible+=farVis>0;}
   }
   // Read a genuinely steep, unobstructed lower-interface section ahead
   // of the board, and check that it lies inside the actual camera view.
   // Never count closing roof or an arbitrary high point as a ramp.
   if(r.phase==='ride'&&!r.inTube&&r.sea.aperture(r.x,r.z)<.65){
     let eligible=0,seen=0;
     for(const lead of [2.4,3.8,5.2,7.0]){
       const z=r.z+lead,ridge=r.sea.ridge(z);
       for(const off of [1.2,2.2,3.2,4.2,5.2]){
         const x=ridge+off,near=r.sea.sample(x,z);
         const rise=r.sea.height(x-.8,z)-r.sea.height(x+.4,z);
         if(r.sea.aperture(x,z)>.35||!(rise>.7&&rise<2.5)||near.sx>-.5||r.sea.terminalFoam(x,z)>.35)continue;
         const q=new THREE.Vector3(x,r.sea.height(x,z)+.18,-z);
         if(!w.pointAir(q))continue;
         eligible++;seen+=onScreen(q);
       }
     }
     if(eligible){visibility.rampEligible++;visibility.rampVisible+=seen>0;visibility.rampSamples.push({time:r.rideTime,visible:seen>0,open:r.openShoulder});if(seen&&!visibility.rampFirst)visibility.rampFirst=r.rideTime;}
   }
   if(r.phase==='ride'&&i%12===0)visibility.frameRecords.push({time:r.rideTime,tube:r.inTube,open:r.openShoulder,cam:cam.position.toArray(),target:cam.target.toArray(),fov:cam.fov,rawZ:env.cfd.rawZ(r.z),rawX:env.cfd.rawX(r.x),waveTime:r.sea.time/env.cfd.timeScale});
   if(r.phase!=='wash'){stats.surfFrames=(stats.surfFrames||0)+1;stats.surfCore=(stats.surfCore||0)+(cam.coreOccluded===0);}
   prev=cam;stats.frames++;stats.dry+=cam.dry;stats.core+=cam.coreOccluded===0;stats.cone+=cam.coneClear;
   if(r.inTube){stats.mouth+=!w.rayBlocked(cam.position,cam.ahead);}
   if(!r.air&&r.z>14&&r.z<65&&r.x>-13&&r.x<8){const hits=[];w.rayBlocked(new THREE.Vector3(r.x,-8,-r.z),new THREE.Vector3(r.x,12,-r.z),hits,.001);if(hits.length){hits.sort((a,b)=>a-b);stats.ground++;stats.maxGroundDelta=Math.max(stats.maxGroundDelta,Math.abs(hits[0]-r.sea.height(r.x,r.z)));}}
  }
 }
}

const summary={stem,aspect:Number(process.env.ASPECT||.462),frames:stats.frames,dry:stats.dry,core:stats.surfCore,surfFrames:stats.surfFrames,framed:stats.framed,cone:stats.cone,coverage:stats.cover/stats.compN,alignment:stats.chase/stats.compN,neutralBig:stats.neutralBig,big:stats.big,neutral:stats.neutral,escape:stats.escape};
for(const mode of ['neutral','escape']){
 const v=summary[mode],window=v.launchTime?v.rampSamples.filter(p=>p.time>=v.launchTime-1.4&&p.time<v.launchTime):[];
 v.approachEligible=window.length;v.approachVisible=window.filter(p=>p.visible).length;
 const first=window.find(p=>p.visible);v.visibleRampLead=first?v.launchTime-first.time:null;
}
const file=process.env.OUT||'../sightline-'+stem+'-'+summary.aspect+'.json';fs.writeFileSync(file,JSON.stringify(summary,null,2));
console.log(JSON.stringify({...summary,neutral:{...summary.neutral,frameRecords:undefined,rampSamples:undefined},escape:{...summary.escape,frameRecords:undefined,rampSamples:undefined}},null,2));

if(stem==='aframe-hero'&&!process.env.PARTIAL){
 const portrait=summary.aspect<1;
 assert.equal(summary.dry,summary.frames,'dry lens');
 assert.equal(summary.cone,summary.frames,'clear near-lens cone');
 assert.equal(summary.framed,summary.frames,'complete rider and fins');
 assert.equal(summary.core,summary.surfFrames,'prewash rider visibility');
 assert.equal(summary.neutralBig,0,'neutral steering cannot jerk the camera');
 assert.ok(summary.big<=1,'at most one collision avoidance move on armed ramp approach');
 assert.ok(summary.coverage>(portrait?.223:.313)&&summary.alignment>.88,'near trailing camera');
 for(const m of [summary.neutral,summary.escape]){
  assert.ok(m.throughEligible>=20&&m.throughVisible/m.throughEligible>.65,'actual visible forward air corridor');
 }
 assert.ok(summary.escape.launchTime>1.8&&summary.escape.visibleRampLead>.25,'real ramp visible before physical launch');
}
