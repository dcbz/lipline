const fs=require('fs'),zlib=require('zlib'),assert=require('node:assert/strict'),Line=require('./ride');global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.4);
const b=zlib.gunzipSync(fs.readFileSync(process.env.PACKED||__dirname+'/wave-assets/cfd/aframe.cfd.gz')),data=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));data.swell='aframe';
const r=C.bindRide(Line.startRide('wedge'),data);
let maxDy=0,foamAt=0,washt=0,clean=false,deep=0,lost=0,gap=0,paddle=0,drop=0,ride=0;
for(let i=0;i<1400&&!r.ended;i++){
 const before=r.y,phase=r.phase;Line.step(r,{steer:0},1/90);
 if(r.phase==='wash'&&phase!=='wash'){
  foamAt=r.sea.terminalFoam(r.x,r.z);
  washt=r.sea.time;
  assert.ok(!r.sea.finished(r.x,r.z),'neutral closeout must occur in real water');
  assert.ok(foamAt>.20||r.sea.lip(r.z).endFoam>.30,'closeout must be from actual lip collapse');
 }
 if(!r.crash&&!r.air)maxDy=Math.max(maxDy,Math.abs(r.y-before));
 if(r.phase==='wash')deep=Math.max(deep,r.sea.height(r.x,r.z)-r.y);else if(!r.crash){lost+=r.groundLost?1/90:0;gap=Math.max(gap,r.y-r.sea.height(r.x,r.z));paddle+=r.phase==='paddle'?1/90:0;drop+=r.phase==='drop'?1/90:0;ride+=r.phase==='ride'?1/90:0;}
 if(r.crash)break;
}
clean=r.ended&&!r.crash&&r.phase==='wash';
// Require a supported paddle-in and ride, not a longer nominal ride
// that begins with the board falling metres above the contact surface.
assert.ok(clean&&maxDy<.145&&paddle>.4&&drop>.35&&ride>2.45&&paddle+drop+ride>3.3&&r.tube>1.5&&washt>0&&lost===0&&gap<.25,JSON.stringify({clean,reason:r.reason,maxDy,lost,gap,paddle,drop,ride,tube:r.tube,foamAt}));
console.log({clean,maxDy,lost,gap,paddle,drop,ride:r.rideTime,tube:r.tube,foamAt,deep,washSeconds:r.phaseTime});
