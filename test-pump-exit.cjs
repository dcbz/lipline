// Time-based thumb strokes, not a solver-aware path. The only cue-aware
// variant waits for the publicly displayed open-shoulder cue, then
// reacts .25s later. No position or height is set by the test.
const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib'),Line=require('./ride');global.Surf=require('./ocean');const CFD=require('./cfd-wave');CFD.configureScale(2.4);
const b=zlib.gunzipSync(fs.readFileSync(__dirname+'/wave-assets/cfd/aframe.cfd.gz'));const d=CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell='aframe';
function run({start=.2,down=.35,up=.4,n=2,go=false,lip='cue',disable=false,held=false,delay=.25}){
 const r=CFD.bindRide(Line.startRide('wedge',0,12345),d);r.sea.disablePump=disable;
 let exit=false,air=false,land=false,peak=0,maxZ=0,tube=0,openAt=0,pumps=0,maxEnergy=0,vAt2=0;const samples=[];
 for(let i=0;i<1500;i++){
  const t=r.rideTime,q=t-start,pumping=q>=0&&q<n*(down+up),drop=q%(down+up)<down;
  if(r.openShoulder&&!openAt)openAt=t;
  const arm=lip==='early'&&q>=n*(down+up)||lip==='cue'&&openAt>0&&t>=openAt+delay;
  const c=air?{}:held?{railAnalog:.5,downFace:true,up:true}:pumping?(drop?{railAnalog:.5,downFace:true,up:true,boost:go}:{railAnalog:-.9,back:true,up:go,boost:go}):arm?{railAnalog:-.9,back:true,lipHeld:true,up:go,boost:go}:{};
  const y=r.y,previousAir=r.air;Line.step(r,c,1/90);
  if(r.phase==='ride'&&!r.air){tube+=r.inTube?1/90:0;maxZ=Math.max(maxZ,r.z);if(t>1.96&&t<2.04)vAt2=Math.max(vAt2,r.vz);}
  if(tube>.5&&!r.air&&r.sea.aperture(r.x,r.z)<.3&&r.sea.terminalFoam(r.x,r.z)<.2&&r.sea.sample(r.x,r.z).sx<-.3)exit=true;
  pumps=r.pumps||0;maxEnergy=Math.max(maxEnergy,r.pumpEnergy||0);
  if(!previousAir&&r.air){air=true;const q=r.launchDiagnostics;assert.equal(r.y,y,'no launch teleport');assert.ok(q.contactRise>2.1&&q.rise>2.4&&q.aperture<.65&&(q.faceRamp||q.wedgeRamp),'release must be from measured rising open ramp');}
  peak=Math.max(peak,r.height||0);if(previousAir&&!r.air&&!r.crash)land=true;
  if(r.crash||r.ended||r.phase==='wash')break;
 }
 return {exit,air,land,peak,maxZ,tube,openAt,pumps,maxEnergy,vAt2,reason:r.reason||'',ride:r.rideTime};
}
const coast=run({lip:'none'}),outside=run({lip:'cue'}),three=run({n:3,lip:'cue',delay:.10}),baseline=run({n:3,lip:'early',disable:true}),pumped=run({n:3,lip:'early'});
assert.ok(coast.exit&&coast.openAt>0&&!coast.air&&!coast.reason&&coast.pumps>=2&&coast.maxZ>115,JSON.stringify(coast));
for(const r of [outside,three,pumped])assert.ok(r.exit&&r.air&&r.land&&r.peak>1&&r.tube>1.2&&!r.reason,JSON.stringify(r));
assert.ok(!baseline.air&&pumped.maxZ>baseline.maxZ+25&&pumped.vAt2>baseline.vAt2+2,'pumping must generate forward momentum and enable a reachable exit');
for(const delay of [.10,.20,.30,.40]){const r=run({delay});assert.ok(r.exit&&r.air&&r.land&&!r.reason&&r.peak>1,JSON.stringify({delay,r}));}
const single=run({held:true,lip:'none'});assert.equal(single.pumps,0,'holding a single rail is not a pump');
const fast=run({down:.05,up:.05,n:8,lip:'none'});assert.equal(fast.pumps,0,'rapid tapping without a loaded descent is not a pump');
console.log({coast,outside,three,baseline,pumped});
