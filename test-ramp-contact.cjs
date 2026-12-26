const assert=require('node:assert/strict'),Line=require('./ride'),{Ocean}=require('./ocean'),{rampPilot}=require('./test-ramp-pilot.cjs');
const dt=1/90;
// Button spamming in the channel/highline is not a jump accelerator.
let denied=0;
for(const seed of [0,1,27,88]){
 const r=Line.startRide('wedge',0,seed);
 for(let i=0;i<650;i++){
  const c={lip:r.phase==='ride'&&i%5===0};
  Line.step(r,c,dt);
  assert.ok(!r.air,'neutral button spam cannot teleport up from the barrel');
  if(c.lip)denied++;
  if(r.ended||r.crash)break;
 }
 assert.ok(!r.crash,'neutral trimming continues through the wedge');
}
let outer=0,large=0,finished=0,contacts=0;
for(const seed of [0,1,8,27,88,1024]){
 const r=Line.startRide('wedge',0,seed),pilot=rampPilot();
 let launch=false,selected=false,landing='',peak=0;
 for(let i=0;i<1500;i++){
  let c=launch?{}:pilot(r,{});
  if(r.air>.15&&!selected){c.legsTap=true;selected=true;}
  const old=r.air;
  Line.step(r,c,dt);
  if(!old&&r.air){
   launch=true;const d=r.launchDiagnostics;
   assert.ok(d.rise>=2.8&&Math.abs(d.height-d.priorY)<.35,'real upward trajectory and no launch height teleport');
   assert.ok(d.contact||d.side>.78||d.end>1.48,'validated physical takeoff edge');
   if(d.side>.78&&!d.contact)outer++;
   if(d.contact)contacts++;
   large+=r.launch>6;
  }
  peak=Math.max(peak,r.height);
  if(old&&!r.air){landing=r.event;break;}
  if(r.crash||r.ended)break;
 }
 console.log(seed,{launch,peak,landing,reason:r.reason,diag:r.launchDiagnostics&&{off:r.launchDiagnostics.off,rise:r.launchDiagnostics.rise,side:r.launchDiagnostics.side,contact:r.launchDiagnostics.contact}});
 assert.ok(launch&&!r.crash&&peak>1&&landing.includes('BARREL ROLL'),'correctly approached section supports a trick and safe touchdown');
 finished++;
}
assert.ok(outer>=4&&large>=5&&finished===6&&contacts>=1);
// Absorbing wall has no reflected kicker; the independently modeled
// terminal bank is distinct. Compare exactly the shared surface ramp.
const withWall=new Ocean('wedge'),without=new Ocean('wedge',0,false);
withWall.advance(4.4);without.advance(4.4);
let maxOn=0,maxOff=0;
for(let z=20;z<62;z+=.5){maxOn=Math.max(maxOn,withWall.launchRamp(withWall.ridge(z)+6.35,z).side);maxOff=Math.max(maxOff,without.launchRamp(without.ridge(z)+6.35,z).side);}
assert.ok(maxOn>1.2&&maxOff===0);
console.log({denied,outer,large,finished,contacts,maxOn,maxOff});
