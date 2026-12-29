const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,DataView,Uint8Array,Int8Array,Uint16Array,Uint32Array,Int16Array,Float32Array,TextDecoder};vm.createContext(env);
for(const [f,e] of [['rider-human.js',''],['cfd-wave.js','this.cfd=CFDWave'],['cfd-water.js',''],['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer']])vm.runInContext(fs.readFileSync(f,'utf8')+'\n'+e,env);
const text=fs.readFileSync(process.env.CAMERA||'break.js','utf8');
vm.runInContext(text+'\nthis.chase=chooseChase;this.heading=trimHeading;this.stabilize=typeof stabilizeView==="function"?stabilizeView:null;',env);
if(process.env.CAMERA){
 const start=text.indexOf('      if(r.crash&&r.wipeBoard&&!r.wide){'),end=text.indexOf('      camera.position.copy',start);
 vm.runInContext('this.oldWipe=function(r,surface,chase,aspect){const camera={aspect};'+text.slice(start,end)+';return chase;}',env);
}
env.cfd.configureScale(2.4);
const stems=process.argv.slice(2).length?process.argv.slice(2):['aframe-hi','aframe-107','aframe-1035','aframe-hero'];
const stride=Number(process.env.STRIDE||3),dt=stride/90;
let all=[];
for(const stem of stems){
 const dec=f=>{const b=require('zlib').gunzipSync(fs.readFileSync(f));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
 const d=env.cfd.decodeBundle(dec('wave-assets/cfd/'+stem+'.cfd.gz'));d.swell='aframe';d.recording=stem;
 for(const [suffix,method] of [['look','decodeLook'],['motion','decodeMotion'],['normals','decodeNormals']])env.cfd[method](dec('wave-assets/cfd/'+stem+'-'+suffix+'.gz'),d);
 const patterns=[];
 if(stem==='aframe-sidewash'&&process.env.QUICK){
  for(const [axis,start,dur] of [[-.7,1,1.6],[-.9,1.8,1.6],[-.7,1.8,1.6]]){
   const c={railAnalog:axis,back:true};patterns.push({mode:`rail ${axis} ${start} ${dur} gofalse`,route:t=>t>=start&&t<start+dur?c:{},time:start});
  }
 }else if(stem==='aframe-hi'){
  for(const [go,axis,start,dur] of [[false,-.45,1,.8],[false,.35,1.8,.35],[true,.5,.25,1.6]]){
   const drive=go?{up:true,boost:true}:{},c={...drive,railAnalog:axis,...(axis<0?{back:true}:{up:true,downFace:true})};
   patterns.push({mode:`rail ${axis} ${start} ${dur} go${go}`,route:t=>t>=start&&t<start+dur?c:drive,time:patterns.length});
  }
 }else for(const go of [false,true])for(const axis of [-.9,-.7,-.45,.35,.5])for(const start of [.25,1,1.8,2.6])for(const dur of [.35,.8,1.6]){
  const drive=go?{up:true,boost:true}:{},c={...drive,railAnalog:axis,...(axis<0?{back:true}:{up:true,downFace:true})};
  const route=t=>t>=start&&t<start+dur?c:drive;
  const r=env.cfd.bindRide(Line.startRide('wedge',0,44),d);
  for(let i=0;i<1100&&!r.crash&&!r.ended;i++)Line.step(r,route(r.rideTime),1/90);
  if(r.crash&&r.wipeBoard&&r.reason==='CAUGHT BY THE LIP')patterns.push({mode:`rail ${axis} ${start} ${dur} go${go}`,route,time:r.rideTime});
 }
 patterns.sort((a,b)=>a.time-b.time);
 const chosen=patterns.length?[patterns[0],patterns[Math.floor(patterns.length/2)],patterns[patterns.length-1]]:[];
 chosen.push({mode:'air',route:()=>({lipHeld:true})});
 chosen.push({mode:'neutral',route:()=>({})});
 chosen.push({mode:'pump',route:t=>t<.2?{}:t<1.7?(t-.2)%.75<.35?{railAnalog:.5,up:true,downFace:true}:{railAnalog:-.9,back:true}:{lipHeld:true}});
 for(const aspect of [.462,1.78])for(const {mode,route} of chosen){
  const r=env.cfd.bindRide(Line.startRide('wedge',0,44),d),scene=new THREE.Scene(),w=env.water(scene,true,d),rig=env.rig(scene);
  let prev=null,priorPlan=null,priorDelta=null,yaw=0,pitch=0,bank=0,once=false,stats={stem,aspect,mode,frames:0,bodyFramed:0,bodyFrames:0,bodyVisible:0,wetRun:0,wetMax:0,rideWet:0,washWet:0,washFrames:0,washJerk:0,washWetMax:0,splashMax:0,roll:0,maxPitch:0,minPitch:0,wipe:0,air:0,dry:0,wipeDry:0,boardVisible:0,boardFramed:0,step:0,angle:0,zoom:0,wipeStep:0,wipeAngle:0,wipeZoom:0,impactStep:0,impactAngle:0,impactZoom:0,jerk:0};
  for(let i=0;i<1150&&!r.ended;i++){
   const c=route(r.rideTime);
   Line.step(r,c,1/90);if(i%stride)continue;
   const a=r.sea.sample(r.x,r.z),turn=env.heading(r),ease=i===0?1:1-Math.exp(-(r.air?11:6.8)*dt);
   yaw+=Math.atan2(Math.sin(turn-yaw),Math.cos(turn-yaw))*ease;
   pitch+=((r.air?Math.atan2(r.vy,r.speed):Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69)-pitch)*ease;
   bank+=((r.air?0:-Math.atan(a.sx)*.55+r.railLoad*.53)-bank)*ease;
   rig(r,pitch,bank,yaw);w(r,r.t);
   let plan=env.chase(r,aspect,yaw,dt,w,priorPlan,rig.anchors());priorPlan=plan;
   let cam=env.stabilize?env.stabilize(r,aspect,dt,w,plan,prev,rig.anchors()):plan;
   const wet=!w.dry(cam.position);stats.dry+=!wet;stats.frames++;stats.wetRun=wet?stats.wetRun+dt:0;stats.wetMax=Math.max(stats.wetMax,stats.wetRun);stats.rideWet+=wet&&!r.crash&&r.phase!=='wash';if(r.phase==='wash'){stats.washFrames++;stats.washWet+=wet;stats.washWetMax=Math.max(stats.washWetMax,stats.wetRun);}stats.splashMax=Math.max(stats.splashMax,cam.lensSplash||0);
   if(r.air)stats.air++;
   const eye=new THREE.PerspectiveCamera(cam.fov,aspect,.035,600);eye.position.copy(cam.position);eye.lookAt(cam.target);eye.updateMatrixWorld(true);
   const dir=cam.target.clone().sub(cam.position).normalize(),cameraPitch=Math.asin(dir.y)*180/Math.PI,up=new THREE.Vector3(0,1,0).applyQuaternion(eye.quaternion);
   stats.roll=Math.max(stats.roll,Math.abs(new THREE.Vector3(1,0,0).applyQuaternion(eye.quaternion).y));stats.maxPitch=Math.max(stats.maxPitch,cameraPitch);stats.minPitch=Math.min(stats.minPitch,cameraPitch);
   if(!r.crash){stats.bodyFrames++;const pts=rig.anchors().slice(0,4);stats.bodyFramed+=pts.every(q=>{const p=q.clone().project(eye);return Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z<1;});stats.bodyVisible+=pts.every(q=>!w.rayBlocked(cam.position,q)||!w.pointAir(q));}

   if(r.crash){
    stats.wipe++;stats.wipeDry+=!wet;
    const b=r.wipeBoard,point=new THREE.Vector3(b.x,b.y,-b.z);
    stats.boardVisible+=!w.rayBlocked(cam.position,point);
    const eye=new THREE.PerspectiveCamera(cam.fov,aspect,.035,600);eye.position.copy(cam.position);eye.lookAt(cam.target);eye.updateMatrixWorld(true);
    const p=point.clone().project(eye);stats.boardFramed+=Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z<1;
   }
   if(prev){
    const delta=cam.position.clone().sub(prev.position),step=delta.length(),angle=cam.target.clone().sub(cam.position).normalize().angleTo(prev.target.clone().sub(prev.position).normalize())*180/Math.PI,zoom=Math.abs(cam.fov-prev.fov);
    stats.step=Math.max(stats.step,step);stats.angle=Math.max(stats.angle,angle);stats.zoom=Math.max(stats.zoom,zoom);
    if(r.crash){stats.wipeStep=Math.max(stats.wipeStep,step);stats.wipeAngle=Math.max(stats.wipeAngle,angle);stats.wipeZoom=Math.max(stats.wipeZoom,zoom);if(stats.wipe===1){stats.impactStep=step;stats.impactAngle=angle;stats.impactZoom=zoom;}if(priorDelta)stats.jerk=Math.max(stats.jerk,delta.distanceTo(priorDelta));}
    if(priorDelta&&r.phase==='wash')stats.washJerk=Math.max(stats.washJerk,delta.distanceTo(priorDelta));priorDelta=delta;
   }
   prev=cam;
  }
  console.log(JSON.stringify(stats));all.push(stats);
 }
}
const w=all.filter(x=>x.wipe>0),sum=(key)=>w.reduce((n,x)=>n+x[key],0),max=(key)=>Math.max(...all.map(x=>x[key]));console.log('SUMMARY',JSON.stringify({wipeRoutes:w.length,wipeFrames:sum('wipe'),dry:sum('wipeDry'),visible:sum('boardVisible'),framed:sum('boardFramed'),impactStep:max('impactStep'),impactAngle:max('impactAngle'),impactZoom:max('impactZoom'),wipeStep:max('wipeStep'),wipeAngle:max('wipeAngle'),wipeZoom:max('wipeZoom'),jerk:max('jerk'),allFrames:all.reduce((n,x)=>n+x.frames,0),allDry:all.reduce((n,x)=>n+x.dry,0),bodyFramed:all.reduce((n,x)=>n+x.bodyFramed,0),bodyFrames:all.reduce((n,x)=>n+x.bodyFrames,0),bodyVisible:all.reduce((n,x)=>n+x.bodyVisible,0),maxWet:max('wetMax'),washWetMax:max('washWetMax'),washJerk:max('washJerk'),washFrames:all.reduce((n,x)=>n+x.washFrames,0),washWet:all.reduce((n,x)=>n+x.washWet,0),rideWet:all.reduce((n,x)=>n+x.rideWet,0),maxSplash:max('splashMax'),maxAngle:max('angle'),maxMove:max('step'),maxRoll:max('roll'),maxPitch:max('maxPitch'),minPitch:Math.min(...all.map(x=>x.minPitch))}));
if(!process.env.CAMERA&&!process.env.SCREEN){assert.ok(w.length>=2);assert.ok(all.every(x=>x.rideWet===0&&x.wetMax<.55));assert.ok(max('angle')<7);assert.ok(max('roll')<1e-6);assert.ok(max('zoom')<1);assert.ok(max('maxPitch')<38&&Math.min(...all.map(x=>x.minPitch))>-56);assert.ok(all.reduce((n,x)=>n+x.bodyFramed,0)/all.reduce((n,x)=>n+x.bodyFrames,0)>.85);assert.ok(max('wipeStep')<=dt*34+.01);
 // A genuine splash may briefly cover a locked-control runout or
 // wipeout; a dry active ride remains mandatory. At 30 fps the old
 // camera had a .789 m wipeout and .48 m wash frame-to-frame kick.
 // Bound acceleration of the actual displayed eye, including closure.
 assert.ok(max('jerk')<=dt*dt*100+.012,'wipeout camera acceleration');
 assert.ok(max('washJerk')<=dt*dt*100+.012,'runout camera acceleration');
 assert.ok(max('washWetMax')<.30,'runout lens submerged too long');
 }
