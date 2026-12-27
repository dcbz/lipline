// Second recording is a heavier, independently simulated closeout.
// The normal wave's existing tests remain unchanged.
const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib'),Line=require('./ride');
global.Surf=require('./ocean');const CFD=require('./cfd-wave');CFD.configureScale(2.4);
const file=__dirname+'/wave-assets/cfd/aframe-1035.cfd.gz';
const bytes=zlib.gunzipSync(fs.readFileSync(file));const data=CFD.decodeBundle(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));data.swell='aframe';
const look=zlib.gunzipSync(fs.readFileSync(file.replace('.cfd.gz','-look.gz')));CFD.decodeLook(look.buffer.slice(look.byteOffset,look.byteOffset+look.byteLength),data);
assert.ok(new CFD.RecordedOcean(data).rampGuide,'recording-specific physical guide required');
function run({mode='neutral',delay=.25,n=2}={}){
 const r=CFD.bindRide(Line.startRide('wedge',0,12345),data);let maxDy=0,gap=0,lost=0,tube=0,paddle=0,drop=0,air=false,land=false,peak=0,openAt=0,exit=false,impact=null,pumps=0,z=0;
 for(let i=0;i<1500&&!r.ended&&!r.crash;i++){
  const t=r.rideTime,q=t-.2,pumping=q>=0&&q<n*.75,down=q%.75<.35;
  if(r.openShoulder&&!openAt)openAt=t;
  let c={};if(mode!=='neutral'&&!air){if(pumping)c=down?{railAnalog:.5,downFace:true,up:true}:{railAnalog:-.9,back:true};else if(mode==='air'&&openAt>0&&t>=openAt+delay)c={railAnalog:-.9,back:true,lipHeld:true};}
  const before=r.y,wasAir=r.air,phase=r.phase;Line.step(r,c,1/90);
  if(r.phase==='wash'&&phase!=='wash'){
   impact={foam:r.sea.terminalFoam(r.x,r.z),closure:r.sea.lip(r.z).endFoam,aperture:r.sea.aperture(r.x,r.z),forward:r.sea.forwardOpenAt(r.x,r.z),finished:r.sea.finished(r.x,r.z)};
  }
  if(!r.crash&&!r.air&&!wasAir)maxDy=Math.max(maxDy,Math.abs(r.y-before));
  if(r.phase==='ride'&&!r.air){tube+=r.inTube?1/90:0;z=Math.max(z,r.z);if(tube>.5&&!r.inTube&&r.sea.aperture(r.x,r.z)<.3&&r.sea.terminalFoam(r.x,r.z)<.2&&r.sea.sample(r.x,r.z).sx<-.3)exit=true;gap=Math.max(gap,r.y-r.sea.height(r.x,r.z));lost+=r.groundLost?1:0;}
  paddle+=r.phase==='paddle'?1/90:0;drop+=r.phase==='drop'?1/90:0;pumps=r.pumps||0;
  if(!wasAir&&r.air){air=true;const a=r.launchDiagnostics;assert.equal(r.y,before,'no launch teleport');assert.ok(a.contactRise>2.1&&a.rise>2.4&&a.aperture<.65&&(a.faceRamp||a.wedgeRamp));}
  if(wasAir&&!r.air&&!r.crash)land=true;
  peak=Math.max(peak,r.height||0);
 }
 return {mode,delay,n,clean:r.ended&&!r.crash,reason:r.reason,phase:r.phase,tube,ride:r.rideTime,maxDy,gap,lost,paddle,drop,air,land,peak,openAt,exit,pumps,z,impact};
}
const closeout=run(),coast=run({mode:'coast'}),air=run({mode:'air'}),three=run({mode:'air',n:3}),late=run({mode:'air',delay:.4});
console.log({closeout,coast,air,three,late});
assert.ok(closeout.clean&&closeout.phase==='wash'&&closeout.tube>1.5&&closeout.ride>2.2&&closeout.paddle>.4&&closeout.drop>.35&&closeout.gap<.18&&closeout.lost===0&&closeout.maxDy<.145,'supported neutral closeout');
assert.ok(closeout.impact.foam>.6&&closeout.impact.closure>.3&&closeout.impact.aperture<.65&&!closeout.impact.forward&&!closeout.impact.finished,'foam and sealed actual barrel at impact');
assert.ok(coast.clean&&coast.exit&&!coast.air&&coast.openAt>0&&coast.pumps>=1&&coast.z>115,'pumping produces an exit without arming LIP');
for(const r of [air,three])assert.ok(r.clean&&r.exit&&r.air&&r.land&&r.peak>1&&r.tube>1.2,'physical outside-ramp launch and landing');
assert.ok(late.clean&&late.exit,'a delayed missed launch can still wash out safely');
