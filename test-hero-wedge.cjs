const fs=require('fs'),zlib=require('zlib'),Line=require('./ride');
global.Surf=require('./ocean'); const C=require('./cfd-wave');C.configureScale(2.4);
const b=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/aframe-hero.cfd.gz'));
const d=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell='aframe';if(process.env.META){const m=JSON.parse(fs.readFileSync(process.env.META));Object.assign(d,{spawn:m.spawn,rampControl:m.rampControl,rampGuide:m.rampGuide,bufferedRampGuide:m.bufferedRampGuide,validationRoute:m.validationRoute});}
const look='wave-assets/cfd/aframe-hero-look.gz';if(fs.existsSync(look)){let a=zlib.gunzipSync(fs.readFileSync(look));C.decodeLook(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength),d)}
const assert=require('node:assert/strict');assert.ok(d.rampGuide&&d.rampControl&&new C.RecordedOcean(d).rampGuide);
function run({mode='neutral',escape=2.4,climb=2.9,n=2,start=.2,delay=.25,go=false,guide=false,down=.35,up=.4,trace=false,analog=-.9,heldAt=0}={}){
 const r=C.bindRide(Line.startRide('wedge',0,44),d);r.sea.disableRampGuide=!guide;
 let minA=999,small=0,openTube=0,wideTube=0;let guidePoints=[];let air=false,land=false,peak=0,gap=0,lost=0,open=0,tube=0,exit=false,rows=[],diagnostics;
 for(let i=0;i<1500&&!r.crash&&!r.ended&&r.phase!=='wash';i++){
  const t=r.rideTime,q=t-start,phase=r.phase,rf=r.sea.sample(r.x,r.z);
  if(r.openShoulder&&!open)open=t;
  let c={};
  if(!air){
   if(mode==='late'&&t>=escape)c=t<climb?{railAnalog:.5,downFace:true,up:true,boost:true}:{railAnalog:-.9,back:true,up:true,boost:true,lipHeld:true};
   if(mode==='neutralgo')c={up:true,boost:go};
   if(mode==='hold'&&(r.phase!=='ride'||t>=heldAt))c={railAnalog:analog,back:true,lipHeld:true,up:go,boost:go};
   if(mode==='pump'||mode==='coast'||mode==='pumpEarly'){
    if(q>=0&&q<n*(down+up))c=q%(down+up)<down?{railAnalog:.5,downFace:true,up:true,boost:go}:{railAnalog:-.9,back:true,up:go,boost:go};
    else if(mode==='pump'&&open>0&&t>=open+delay||mode==='pumpEarly'&&q>=n*(down+up))c={railAnalog:-.9,back:true,lipHeld:true,up:go,boost:go};
   }
  }
  if(trace&&phase==='ride'&&!r.air&&i%3===0)guidePoints.push([r.sea.time/C.timeScale,C.rawX(r.x),C.rawZ(r.z),r.vx*C.timeScale/C.scale,r.vz*C.timeScale/C.scale].map(x=>+x.toFixed(7)));
  if(trace&&phase==='ride'&&i%9===0)rows.push({t:+t.toFixed(2),x:+r.x.toFixed(1),z:+r.z.toFixed(1),vx:+r.vx.toFixed(1),vz:+r.vz.toFixed(1),a:+r.sea.aperture(r.x,r.z).toFixed(2),sx:+rf.sx.toFixed(2),open:r.openShoulder,tube:r.inTube,roof:r.sea.roofAhead(r.x,r.z,r.vx,r.vz),cue:r.cue});
  const y=r.y,wasAir=r.air;Line.step(r,c,1/90);
  if(r.phase==='ride'&&!r.air){tube+=r.inTube?1/90:0;if(r.inTube){let a=r.sea.aperture(r.x,r.z);minA=Math.min(minA,a);small+=a<1.8?1/90:0;wideTube+=a>2.5?1/90:0;openTube+=r.sea.forwardOpenAt(r.x,r.z)?1/90:0;}gap=Math.max(gap,r.y-r.sea.height(r.x,r.z));lost+=!!r.groundLost;if(tube>.5&&!r.inTube&&r.sea.aperture(r.x,r.z)<.3&&r.sea.terminalFoam(r.x,r.z)<.2&&r.sea.sample(r.x,r.z).sx<-.3)exit=true}
  if(!wasAir&&r.air){air=true;diagnostics=r.launchDiagnostics;if(y!==r.y)throw Error('teleport')}
  if(wasAir&&!r.air&&!r.crash)land=true;
  peak=Math.max(peak,r.height||0);
 }
 return {mode,escape,climb,n,start,delay,go,guide,ride:+r.rideTime.toFixed(2),z:+r.z.toFixed(1),clean:!r.crash,reason:r.reason,air,land,peak:+peak.toFixed(2),tube:+tube.toFixed(2),open:+open.toFixed(2),exit,lost,gap:+gap.toFixed(2),pumps:r.pumps,minA:+minA.toFixed(2),small:+small.toFixed(2),openTube:+openTube.toFixed(2),wideTube:+wideTube.toFixed(2),diagnostics,rows,guidePoints:trace?guidePoints:undefined};
}

const neutral=run({mode:'neutral',guide:true}),go=run({mode:'neutralgo',go:true,guide:true});
// This separate swell is a more demanding, longer barrel. Neutral
// and GO trim remain clean; escaping to the ramp requires actual pumping.
// The established CFD69 wedge's original easier-exit tests remain intact.
for(const r of [neutral,go])assert.ok(r.clean&&r.openTube>1.0&&r.wideTube>.8,JSON.stringify(r));
let holds=0,coasts=0,airs=0,clean=0,maxPeak=0,exits=0;
for(const go of [false,true])for(const analog of [-.6,-.8,-.9]){
 const r=run({mode:'hold',guide:true,go,analog});assert.ok(r.clean&&r.air&&r.land&&r.peak>.70,JSON.stringify(r));holds++;
}
for(const go of [false,true])for(const n of [1,2,3])for(const start of [.15,.2,.25]){
 const r=run({mode:'coast',guide:true,go,n,start,delay:.15});coasts+=+r.clean;
 for(const delay of [.15,.25,.35,.45]){
  const a=run({mode:'pump',guide:true,go,n,start,delay});
  if(a.clean)clean++;
  if(a.clean&&a.air&&a.land){airs++;exits+=a.exit;maxPeak=Math.max(maxPeak,a.peak);assert.ok(a.diagnostics.contactRise>2.1&&a.diagnostics.rise>2.4&&a.diagnostics.aperture<.65&&(a.diagnostics.faceRamp||a.diagnostics.wedgeRamp));}
 }
}
assert.ok(coasts>=16&&clean>=65&&airs>=30&&exits>=20&&maxPeak>1.8,JSON.stringify({coasts,clean,airs,exits,maxPeak}));
console.log({neutral,go,holds,coasts,totalCoasts:18,clean,airs,totalPumps:72,maxPeak,exits});
