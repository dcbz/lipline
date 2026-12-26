const assert=require('node:assert/strict'),Line=require('./ride');
const {rampPilot}=require('./test-ramp-pilot.cjs');
function run(mode,section,seed=0){
 const r=Line.startRide('wedge',0,seed),pilot=rampPilot(section==='closeout'?'closeout':'wedge');let launched=false,press=false,combo=false,rollStart=0,back=false,recovered=false,landing='',peak=0,maxYaw=0,maxRoll=0,maxPitch=0,sequence=[],recoverySteps=0,prevYaw=null,arsOrientation=0;
 for(let i=0;i<1600;i++){
  let c={};
  if(r.phase==='ride'){
   if(!r.air&&!launched)pilot(r,c);
   if(r.air>.15&&!press){
    if(mode==='backflip'){c.lip=true;c.back=true;}
    else c.legsTap=true;
    press=true;rollStart=r.air;
   }
   if(mode.startsWith('ars')&&r.airTrick==='roll'&&!combo&&r.air>rollStart+.22){if(mode==='arsDouble')c.legsTap=true;else c.lip=true;c.steer=mode==='arsReverse'?.8:0;combo=true;}
  }
  const was=r.air;Line.step(r,c,1/90);if(!was&&r.air)launched=true;
  if(r.air){peak=Math.max(peak,r.height);maxYaw=Math.max(maxYaw,Math.abs(r.airYaw));maxRoll=Math.max(maxRoll,Math.abs(r.angle));maxPitch=Math.max(maxPitch,Math.abs(r.airPitch));
    if(r.airTrick&&sequence.at(-1)!==r.airTrick)sequence.push(r.airTrick);
    if(r.airTrick==='ars'&&r.arsSpinPhase>0&&arsOrientation===0)arsOrientation=Math.abs(r.angle);
  }
  if(was&&!r.air)landing=r.event;
  if(r.backflipRecovery>0){
    if(!back){back=true;assert.ok(Math.abs(r.surfaceAngle-Math.PI)<.01,'backward-facing touchdown');}
    if(prevYaw!==null)assert.ok(Math.abs(r.surfaceAngle-prevYaw)<.15,'surface half turn continuous');
    prevYaw=r.surfaceAngle;recoverySteps++;
  }
  if(back&&!r.backflipRecovery&&!r.air&&r.surfaceAngle===0)recovered=true;
  if(r.crash||r.ended)break;
 }
 return {sequence,peak,maxYaw,maxRoll,maxPitch,back,recovered,recoverySteps,arsOrientation,landing,event:r.event,reason:r.reason,phase:r.phase,combo};
}
for(const mode of ['backflip','ars','arsReverse','arsDouble']){
 const r=run(mode,'closeout');console.log(mode,r);
 assert.ok(!r.reason&&r.phase==='wash'&&r.peak>2);
 if(mode==='backflip'){
  assert.deepEqual(r.sequence,['backflip']);assert.ok(r.maxPitch>6.1&&r.maxYaw>3.0&&r.back&&r.recovered&&r.recoverySteps>30);
  assert.match(r.landing,/BACKFLIP/);assert.match(r.event,/BACKFLIP 180/);
 }else{
  assert.deepEqual(r.sequence,['roll','ars']);
  assert.ok(r.combo&&r.arsOrientation>6.1&&r.maxYaw>6.1&&r.maxRoll>6.1,'roll finishes before spin');
  assert.match(r.landing,/ARS/);
 }
}
for(const seed of [0,1,27,88]){
 for(const mode of ['backflip','ars']){
  const r=run(mode,'first-wedge',seed);console.log('ordinary wedge',seed,mode,r.landing,r.reason||r.phase);
  assert.ok(!r.reason&&r.phase==='wash'&&r.peak>1.5,'ordinary wedge trick remains playable through the full ride');
  assert.match(r.landing,mode==='backflip'?/BACKFLIP/:/ARS/);
  if(mode==='backflip')assert.ok(r.back&&r.recovered);
 }
}
