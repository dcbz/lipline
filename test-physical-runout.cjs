const fs=require('fs'),zlib=require('zlib'),assert=require('node:assert/strict'),Line=require('./ride');global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.4);
const b=zlib.gunzipSync(fs.readFileSync(process.env.PACKED||__dirname+'/wave-assets/cfd/aframe.cfd.gz')),data=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));data.swell='aframe';
const r=C.bindRide(Line.startRide('wedge'),data);
let maxDy=0,foamAt=0,washt=0,clean=false,deep=0;
for(let i=0;i<1400&&!r.ended;i++){
 const before=r.y,phase=r.phase;Line.step(r,{steer:0},1/90);
 if(r.phase==='wash'&&phase!=='wash'){
  foamAt=r.sea.terminalFoam(r.x,r.z);
  washt=r.sea.time;
  assert.ok(!r.sea.finished(r.x,r.z),'neutral closeout must occur in real water');
  assert.ok(foamAt>.20||r.sea.lip(r.z).endFoam>.30,'closeout must be from actual lip collapse');
 }
 if(!r.crash&&!r.air)maxDy=Math.max(maxDy,Math.abs(r.y-before));
 if(r.phase==='wash')deep=Math.max(deep,r.sea.height(r.x,r.z)-r.y);
 if(r.crash)break;
}
clean=r.ended&&!r.crash&&r.phase==='wash';
assert.ok(clean&&maxDy<.145&&r.rideTime>2.8&&r.tube>1.5&&washt>0,JSON.stringify({clean,reason:r.reason,maxDy,ride:r.rideTime,tube:r.tube,foamAt}));
console.log({clean,maxDy,ride:r.rideTime,tube:r.tube,foamAt,deep,washSeconds:r.phaseTime});
