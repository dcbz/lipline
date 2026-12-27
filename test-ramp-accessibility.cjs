// Broad time-based input sweep: no solver-aware steering or launch.
// The recorded ramp must still produce a real rising contact and dry exit.
const assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib'),Line=require('./ride');
global.Surf=require('./ocean');
const CFD=require('./cfd-wave');CFD.configureScale(2.4);
const b=zlib.gunzipSync(fs.readFileSync(__dirname+'/wave-assets/cfd/aframe.cfd.gz'));
const data=CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));data.swell='aframe';
function run(escape,climb,go,amount=-.9,options={}){
  const r=CFD.bindRide(Line.startRide('wedge'),data,{});
  if(options.noAssist)r.sea.disableRampGuide=true;
  let air=false,peak=0,clean=false,wipe=false,loss=0,lastY=r.y,lastV=null,accel=0,gap=0,assist=0,diagnostics=null;
  for(let i=0;i<1200;i++){
    const t=r.rideTime,oldPhase=r.phase,before=r.air;
    let input=t<escape?{}:t<climb?{railAnalog:.5,up:go,boost:go}:{railAnalog:amount,up:go,boost:go,lipHeld:!options.noLip};
    if(air)input={};
    Line.step(r,input,1/90);
    if(r.rampAssisting)assist++;
    if(!before&&r.air){air=true;diagnostics=r.launchDiagnostics;assert.equal(r.y,lastY,'takeoff has no vertical teleport');assert.ok(diagnostics.contactRise>2.1&&diagnostics.rise>2.4&&(diagnostics.faceRamp||diagnostics.wedgeRamp),'launch physically rises on the recorded surface');}
    if(!r.air&&!before&&!r.crash&&oldPhase==='ride'&&r.phase==='ride'){
      let v=(r.y-lastY)*90;
      if(lastV!==null)accel=Math.max(accel,Math.abs(v-lastV)*90);
      lastV=v;gap=Math.max(gap,r.y-r.sea.height(r.x,r.z));loss+=r.groundLost?1:0;
    }else lastV=null;
    lastY=r.y;peak=Math.max(peak,r.height||0);
    if(r.crash||r.phase==='wash'||r.ended){clean=!r.crash;wipe=!!r.crash;break;}
  }
  return {air,peak,clean,wipe,accel,gap,loss,assist,diagnostics};
}
const steps=[];for(const go of [false,true]){
  for(const escape of [.25,.5,.75,1,1.25])for(const dur of [.15,.30,.45,.60,.80])steps.push([escape,escape+dur,go]);
  for(const t of [.2,.5,.8,1.1,1.4,1.7])steps.push([t,t,go]);
}
const results=steps.map(x=>run(...x)),big=results.filter(r=>r.air&&r.peak>1&&r.clean),wipes=results.filter(r=>r.wipe);
const neutral=run(999,999,false);
assert.ok(big.length>=35,'ordinary timing window should admit most purposeful attempts');
assert.ok(wipes.length<=13,'assistance must avoid arbitrary lip collisions');
assert.ok(neutral.clean&&!neutral.air&&!neutral.assist&&neutral.gap<.18&&neutral.loss===0&&neutral.accel<110,JSON.stringify(neutral));
for(const t of [.2,.5,.8,1.1]){
  const attempt=run(t,t,false,-.9);
  assert.ok(attempt.air&&attempt.clean&&attempt.peak>1,'simple hold and carve works without GO at '+t);
}
for(const t of [.2,.5,.8,1.1]){
  const attempt=run(t,t,false,-.9,{noLip:true});
  assert.ok(!attempt.air&&!attempt.assist,'carve alone may not trigger assisted launch');
}
const onlyLip=run(.8,.8,false,0);assert.ok(!onlyLip.air&&!onlyLip.assist,'LIP without a climb supplies no lift');
const noAssist=run(.8,.8,false,-.9,{noAssist:true});assert.ok(!noAssist.assist);
console.log({attempts:steps.length,cleanAirs:big.length,wipes:wipes.length,neutralVerticalAcceleration:neutral.accel,neutralGap:neutral.gap,neutralLostContact:neutral.loss});
