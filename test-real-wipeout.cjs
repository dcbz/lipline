// A true mistimed lip approach remains a wipeout even though a landed
// terminal whitewater section can now be ridden straight out.
const fs=require('node:fs'),zlib=require('node:zlib'),assert=require('node:assert/strict'),Line=require('./ride');global.Surf=require('./ocean');const CFD=require('./cfd-wave');CFD.configureScale(2.4);
const bytes=zlib.gunzipSync(fs.readFileSync(__dirname+'/wave-assets/cfd/aframe.cfd.gz'));const data=CFD.decodeBundle(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));data.swell='aframe';
const r=CFD.bindRide(Line.startRide('wedge',0,1),data);
// Miss the reachable ramp by dropping late, then forcing a committed
// climb against the closing lip. Early pre-planing holds are now buffered.
for(let i=0;i<1100&&!r.crash&&!r.ended;i++){
 const t=r.rideTime;Line.step(r,t<1?{}:t<1.6?{railAnalog:.5}:{railAnalog:-.9,back:true,lipHeld:true},1/90);
}
assert.ok(r.crash&&r.reason==='CAUGHT BY THE LIP'&&r.wipeBoard?.vy>5,'mistimed armed climb must cause a real wipeout');
let separation=0,depth=0;
for(let i=0;i<50;i++){
 Line.step(r,{},1/90);const b=r.wipeBoard;
 separation=Math.max(separation,Math.hypot(b.x-r.x,b.y-r.y,b.z-r.z));
 depth=Math.max(depth,r.sea.height(r.x,r.z)-r.y);
}
assert.ok(separation>1&&depth>.3,'the thrown board and submerged rider must move independently');
console.log({reason:r.reason,separation,depth});
