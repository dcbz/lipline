// Regression for the new tracked A-frame: no vertical teleport while
// paddling, dropping in, trimming or washing out. Air requires actual
// rising contact and a clear trajectory; deliberate wipeouts are okay.
const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib'),Line=require('./ride');
global.Surf=require('./ocean');
const C=require('./cfd-wave');C.configureScale(Number(process.env.SCALE||2.4));
const b=zlib.gunzipSync(fs.readFileSync(process.env.PACKED||__dirname+'/wave-assets/cfd/aframe.cfd.gz'));
const d=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell='aframe';
const spawn=JSON.parse(process.env.SPAWN||'{}');
let clean=0,wipes=0,maxRise=0,maxFall=0,steps=0,maxRide=0,maxTube=0;
for(const input of [{at:999,n:0},...([.5,1,1.5,2,2.6,3.2,3.8].flatMap(at=>[-.25,.25,-.5,.5,-.8,.8].map(n=>({at,n}))))]){
 const r=C.bindRide(Line.startRide('wedge'),d,spawn);
 for(let i=0;i<1300;i++){
  const {y,phase,air,crash}=r,t=r.rideTime;
  const steer=t>=input.at&&t<input.at+.45?input.n:0;
  Line.step(r,{steer},1/90);
  if(!r.air&&!air&&!crash&&!r.crash){
   const dy=r.y-y;maxRise=Math.max(maxRise,dy);maxFall=Math.max(maxFall,-dy);steps++;
   assert.ok(dy<=.145||phase!=='ride'&&r.phase==='wipeout','grounded board rose '+dy+' in '+phase);
  }
  assert.ok(!r.air,'no LIP input must not create a scored aerial');
  if(r.phase==='wash'||r.crash||r.ended)break;
 }
 clean+=r.phase==='wash';wipes+=!!r.crash;maxRide=Math.max(maxRide,r.rideTime);maxTube=Math.max(maxTube,r.tube);
}
console.log({clean,wipes,maxRise,maxFall,steps,maxRide,maxTube});
assert.ok(clean>=Number(process.env.MINCLEAN||36),'ordinary control must not make most rides wipe out');
