const fs=require('fs'),vm=require('vm'),assert=require('assert'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,DataView,Uint8Array,Uint16Array,Uint32Array,Int16Array,Float32Array,TextDecoder};
vm.createContext(env);
for(const [f,e] of [['rider-human.js',''],['cfd-wave.js','this.cfd=CFDWave'],['cfd-water.js',''],['water.js','this.water=buildWater'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase;this.heading=trimHeading']])vm.runInContext(fs.readFileSync(f,'utf8')+'\n'+e,env);
if(process.env.SCALE)env.cfd.configureScale(Number(process.env.SCALE));
const b=require('zlib').gunzipSync(fs.readFileSync(process.env.PACKED||'wave-assets/cfd/bank.cfd.gz')),data=env.cfd.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
let stats={frames:0,dry:0,core:0,cone:0,mouth:0,ground:0,maxGroundDelta:0,maxXJump:0,launches:0,landings:0,maxLaunchDelta:0};
for(const [t,z,off] of (process.env.BIG?[[.66,-1.5,6.5]]:[[.7,-1,6.4],[.7,-2.5,5.4],[.6,0,5.8]])){
 for(const mode of ['neutral','bottom','late']){
  const r=Line.startRide('wedge',0,1);env.cfd.bindRide(r,data,{t,z,off});let prev=null,air=false,priorX=r.x;const scene=new THREE.Scene(),w=env.water(scene,true,data),rig=env.rig(scene);
  for(let i=0;i<520;i++){
   const c={up:true,steer:0};
   if(r.phase==='ride'&&mode!=='neutral'){c.steer=r.rideTime<(mode==='bottom'?.30:.55)?.45:-.9;c.lipHeld=true;}
   Line.step(r,c,1/90);
   stats.maxXJump=Math.max(stats.maxXJump,Math.abs(r.x-priorX));priorX=r.x;
   if(r.air&&!air){air=true;stats.launches++;const d=r.launchDiagnostics;assert.ok(d.frame!==undefined&&d.contactRise>2.65&&d.aperture<.6&&Math.abs(d.height-d.priorY)<.35);
    w(r,r.t);const heights=[];w.rayBlocked(new THREE.Vector3(d.x,-8,-d.z),new THREE.Vector3(d.x,12,-d.z),heights,.001);heights.sort((a,b)=>a-b);
    if(heights.length){const delta=Math.abs(heights[0]-d.height);stats.maxLaunchDelta=Math.max(stats.maxLaunchDelta,delta);console.log('launch',mode,t,z,off,'delta',delta.toFixed(3),'rise',d.rise,'frame',d.frame);}
   }
   if(air&&!r.air){stats.landings+=!r.crash;break;}
   if(r.crash||r.ended)break;
   if(i%12||r.phase!=='ride')continue;
   const yaw=env.heading(r),a=r.sea.sample(r.x,r.z),pitch=Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69;
   rig(r,pitch,-Math.atan(a.sx)*.55+r.railLoad*.53,yaw);w(r,r.t);
   const aspect=i%24?16/9:.66,cam=env.chase(r,aspect,yaw,.12,w,prev,rig.anchors());prev=cam;stats.frames++;stats.dry+=cam.dry;stats.core+=cam.coreOccluded===0;stats.cone+=cam.coneClear;
   if(r.inTube){stats.mouth+=!w.rayBlocked(cam.position,cam.ahead);}
   if(!r.air&&r.z>14&&r.z<33&&r.x>-13&&r.x<8){const hits=[];w.rayBlocked(new THREE.Vector3(r.x,-8,-r.z),new THREE.Vector3(r.x,12,-r.z),hits,.001);if(hits.length){hits.sort((a,b)=>a-b);stats.ground++;stats.maxGroundDelta=Math.max(stats.maxGroundDelta,Math.abs(hits[0]-r.sea.height(r.x,r.z)));}}
  }
 }
}
console.log(stats);
