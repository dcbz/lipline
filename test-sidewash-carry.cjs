const fs=require('fs'),zlib=require('zlib'),assert=require('node:assert/strict'),Line=require('./ride');global.Surf=require('./ocean');const C=require('./cfd-wave'); C.configureScale(2.4);
const b=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/aframe-107.cfd.gz')),d=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell='aframe';
const o=new C.RecordedOcean(d);
let forward=0,reverse=0,lateral=0,peak=0;
for(let n=0;n<d.frames.length;n+=8){
 const f=d.frames[n];o.time=f.time*C.timeScale;o.frame=f;
 const v=f.velocity;
 for(let j=1;j<v.nz-1;j+=3)for(let i=1;i<v.nx-1;i+=3){
   const x=C.worldX(v.x+i*v.step),z=C.worldZ(v.z+j*v.step);
   if(o.hitsBreakwall(x,z))continue;
   const u=C.velocity(f,x,z),c=o.sidewashAt(x,z,0,0);
   assert.ok(c>=0&&c<=Math.max(0,u.uz)+1e-5);
   if(u.uz<-.25){assert.ok(c<1e-5,'negative flow must never push downline');reverse++;}
   if(u.uz>.25&&u.uz>.91*(Math.abs(u.ux)+.3)){assert.ok(c>0);forward++;peak=Math.max(peak,c);}
   if(u.uz>0&&u.uz<.12*(Math.abs(u.ux)+.3)){assert.ok(c<1e-5);lateral++;}
 }
}
assert.ok(forward>25&&reverse>25&&lateral>25);
function ride(disable){
 const r=C.bindRide(Line.startRide('wedge',0,44),d);
 if(disable)r.sea.sidewashAt=()=>0;
 const samples=[];let peak=0;
 for(let i=0;i<1000&&!r.crash&&!r.ended&&r.phase!=='wash';i++){
  Line.step(r,{},1/90);
  if(r.phase==='ride'){samples.push({t:r.rideTime,vz:r.vz,carry:r.sidewashCarry});peak=Math.max(peak,r.sidewashCarry||0);}
 }
 return {samples,peak,clean:!r.crash};
}
const a=ride(false), b0=ride(true);
let positive=0,boost=0;
for(let i=0;i<Math.min(a.samples.length,b0.samples.length);i++){const x=a.samples[i],y=b0.samples[i];if(x.carry>.10){positive++;boost=Math.max(boost,x.vz-y.vz);}}
assert.ok(a.clean&&b0.clean&&a.peak>.15&&positive>10&&boost>.1,JSON.stringify({peak:a.peak,positive,boost,clean:a.clean}));
console.log({forward,reverse,lateral,peakCurrent:peak,sidewashCarry:a.peak,positiveFrames:positive,maxDownlineSpeedGain:boost});
