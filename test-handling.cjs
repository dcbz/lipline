const fs=require('fs'),zlib=require('zlib'),assert=require('node:assert/strict'),vm=require('vm'),Line=require('./ride');global.Surf=require('./ocean');const CFD=require('./cfd-wave');
for(const name of ['bank','peel']){
 CFD.configureScale(name==='bank'?1.9:2.2);const b=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/'+name+'.cfd.gz')),data=CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
 for(const mode of ['neutral','gentle','climb','escape']){
  const r=CFD.bindRide(Line.startRide('wedge'),data),dt=1/90;let yJump=0,xAccel=0,jerk=0,dy=0,dist=0,steps=0,maxDelta=0,err=0,peak=0,launch=0;
  for(let i=0;i<1000;i++){
   const t=r.rideTime,steer=mode==='gentle'?.36*Math.sin(t*5):0;
   const c={steer,up:mode==='escape'&&t>.8,downFace:mode==='escape'&&t>.8&&t<1.3,back:(mode==='escape'&&t>=1.3)||(mode==='climb'&&t>.6),lipHeld:(mode==='escape'&&t>=1.3)||(mode==='climb'&&t>.6)};
   const oldY=r.y,oldX=r.vx,oldAir=r.air,oldPhase=r.phase;
   Line.step(r,c,dt);if(!oldAir&&!r.air&&!r.crash&&r.phase==='ride'&&oldPhase==='ride'){
    const delta=r.y-oldY,acc=(r.vx-oldX)/dt;steps++;yJump=Math.max(yJump,Math.abs(delta));xAccel=Math.max(xAccel,Math.abs(acc));jerk+=Math.abs(delta-dy);dy=delta;dist+=Math.abs(delta);let e=Math.abs(r.sea.height(r.x,r.z)-r.y);maxDelta=Math.max(e,maxDelta);err+=e;
   }
   if(r.air&&!oldAir)launch++;peak=Math.max(peak,r.height); if(r.crash||r.ended)break;
  }
  // The exact surface remains authoritative for a launch/wipeout. The
  // smoothed contact cannot float far above it or bury the board.
  assert.ok(maxDelta<=.171,name+' contact interpolation escaped its bound');
  if(mode==='neutral')assert.ok(!r.crash,name+' neutral rider should run out into foam');
  if(mode==='neutral'||mode==='gentle'){
    assert.ok(launch===0,name+' accidental aerial');
    assert.ok(xAccel<(mode==='neutral'?15:60),name+' rail acceleration spike '+xAccel);
    assert.ok(jerk/steps<.008,name+' framewise vertical jitter '+jerk/steps);
    assert.ok(r.tube>.4,name+' lost access to the pocket');
  }
  console.log(name,mode,{steps,yJump:+yJump.toFixed(3),xAccel:+xAccel.toFixed(1),verticalJitter:+(jerk/steps).toFixed(3),dist:+dist.toFixed(2),maxDelta:+maxDelta.toFixed(3),meanDelta:+(err/steps).toFixed(3),launch,peak:+peak.toFixed(2),barrel:+r.tube.toFixed(2),ride:+r.rideTime.toFixed(2),reason:r.reason,event:r.event});
 }
}

// Test the same controls mapper used by the browser at partial stick
// deflection, not merely the physics API's full keyboard commands.
const raw=fs.readFileSync(__dirname+'/heat.js','utf8');
const env={keys:new Set(),input:{},tg:{active:true,x:0,y:0},mouse:0,mouseAt:-1000,
 go:false,lip:false,lipPointer:-1,legs:false,legsTap:false,Line,performance:{now:()=>0}};
vm.createContext(env);vm.runInContext(raw.slice(raw.indexOf('function controls()'),raw.indexOf('function hud('))+'\nthis.map=controls;',env);
for(const y of [0,.10,.30,.50,1,-.30,-.50,-1]){
 env.tg.y=y;env.map();
 assert.ok(Number.isFinite(env.input.railAnalog));
 if(Math.abs(y)<=.12)assert.ok(Math.abs(env.input.railAnalog)<1e-6);
 if(y===.30)assert.ok(env.input.railAnalog<0&&env.input.railAnalog>-.25);
 if(y===-.30)assert.ok(env.input.railAnalog>0&&env.input.railAnalog<.15);
 if(y===1)assert.ok(Math.abs(env.input.railAnalog+.9)<1e-6);
 if(y===-1)assert.ok(Math.abs(env.input.railAnalog-.5)<1e-6);
}
env.tg.active=false;env.map();assert.equal(env.input.railAnalog,null);
console.log('Progressive touch input and recorded-surface stability passed');
