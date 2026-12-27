// Exercise the real CFD recording, not the analytic fallback. The player
// may hold LIP and climb from the paddle-in or immediately after the drop.
const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib'),Line=require('./ride');global.Surf=require('./ocean');const CFD=require('./cfd-wave');CFD.configureScale(2.4);
const bytes=zlib.gunzipSync(fs.readFileSync(__dirname+'/wave-assets/cfd/aframe.cfd.gz'));const data=CFD.decodeBundle(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));data.swell='aframe';
let attempts=0,clean=0,minPeak=Infinity;
for(const go of [false,true])for(const start of [-1,0,.05,.1,.15,.2,.25,.3,.5]){
 const r=CFD.bindRide(Line.startRide('wedge',0,1+attempts*2231),data);let air=false,peak=0,land=false,lastY=r.y,priorHeld=false;
 for(let i=0;i<1200;i++){
  const before=r.air,active=!air&&(start<0||r.phase==='ride'&&r.rideTime>=start);
  const c=air?{}:{up:go,boost:go,...(active?{railAnalog:-.9,back:true,lipHeld:true,lip:!priorHeld}:{})};
  Line.step(r,c,1/90);priorHeld=active;
  assert.ok(!r.crash,JSON.stringify({go,start,t:r.t,reason:r.reason}));
  if(!before&&r.air){const d=r.launchDiagnostics;air=true;assert.ok(r.rideTime>1&&d.contactRise>2.1&&d.rise>2.4&&(d.faceRamp||d.wedgeRamp),'actual ramp release required');assert.equal(r.y,lastY,'no vertical launch snap');}
  peak=Math.max(peak,r.height||0);lastY=r.y;
  if(before&&!r.air){land=true;break;}if(r.ended||r.phase==='wash')break;
 }
 attempts++;minPeak=Math.min(minPeak,peak);assert.ok(air&&land&&peak>1,JSON.stringify({go,start,air,land,peak}));clean++;
}
for(const go of [false,true])for(const lipHeld of [false,true]){
 const r=CFD.bindRide(Line.startRide('wedge'),data);for(let i=0;i<1200&&!r.ended;i++){Line.step(r,{up:go,boost:go,lipHeld},1/90);assert.ok(!r.crash&&!r.air,JSON.stringify({go,lipHeld,t:r.t,ride:r.rideTime,air:r.air,reason:r.reason}));}
 assert.ok(r.ended);
}
console.log({attempts,clean,minPeak});
