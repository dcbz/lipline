const assert=require('node:assert/strict'),Line=require('./ride');
function run(mode){
 const r=Line.startRide('wedge',0,0);let launch=false,pressed=false,held=false,holdTicks=0,releaseAt=-1,doneAt=-1,apex=0,land='',lastRoll=0,maxStep=0,holdValues=[],crash='';
 for(let i=0;i<1500;i++){
  const c={lipHeld:false};
  if(r.phase==='ride'&&!r.air&&!launch&&r.rampType==='closeout'&&r.ramp>=0){c.lip=true;launch=true;}
  if(r.air>.15&&!pressed){c.lip=true;pressed=true;held=mode!=='tap';}
  if(held&&mode==='release'&&holdTicks>=75){held=false;releaseAt=r.air;}
  c.lipHeld=held;
  const was=r.air;Line.step(r,c,1/90);
  if(r.air&&r.airTrick==='invert'){
   maxStep=Math.max(maxStep,Math.abs(r.angle-lastRoll));lastRoll=r.angle;apex=Math.max(apex,r.angle);
   if(r.invertStage==='hold'){holdTicks++;holdValues.push(r.angle);}
   if(r.trickDone&&doneAt<0)doneAt=r.air;
  }
  if(r.crash){crash=r.reason;break;}
  if(was&&!r.air){land=r.event;break;}
 }
 return {apex,holdTicks,releaseAt,doneAt,holdValues,land,crash,maxStep};
}
const tap=run('tap'),release=run('release'),tooLong=run('hold');
console.log({tap:{...tap,holdValues:tap.holdValues.length},release:{...release,holdValues:release.holdValues.length},tooLong:{...tooLong,holdValues:tooLong.holdValues.length}});
assert.ok(tap.apex>2.7&&tap.holdTicks>=4&&/INVERT/.test(tap.land),'tap retains complete invert');
assert.ok(release.holdTicks>=75&&release.holdValues.every(x=>Math.abs(x-2.77)<.001)&&release.doneAt>release.releaseAt+.16&&/INVERT/.test(release.land),'held apex stays stable until release, then recover and score');
assert.ok(tooLong.holdTicks>release.holdTicks&&tooLong.crash==='BAD LANDING','landing while held is a wipeout, no automatic artificial flip');
