const assert=require('node:assert/strict'),{create,step}=require('./ride'),{waveProfile,Ocean}=require('./ocean');
const seeds=[1,2,3,8,27,88,1024,65535];
assert.deepEqual(waveProfile('wedge',27),waveProfile('wedge',27));
assert.notDeepEqual(waveProfile('wedge',27),waveProfile('wedge',88));
const times=[],ramps=[],rebound=[];
for(const seed of seeds){
 const r=create('wedge',0,seed);let start=-1,peak=0,rampTicks=0,barrel=0,maxH=0;
 for(let i=0;i<12*90;i++){
  step(r,{},1/90);if(r.crash)break;
  const z=r.z,s=r.sea.launchRamp(r.sea.ridge(z)+6.35,z);if(s.side>.55){if(start<0)start=r.t;rampTicks++;}
  if(r.inTube)barrel++;
  peak=Math.max(peak,r.sea.sample(r.x,r.z).rebound);
  if(i%90===0)for(let j=0;j<r.sea.h.length;j+=11)maxH=Math.max(maxH,Math.abs(r.sea.h[j]));
 }
 assert.ok(!r.crash&&start>0&&rampTicks>6&&maxH<4.8,'stable playable wedge '+seed);
 times.push(start);ramps.push(rampTicks);rebound.push(peak);
 console.log('seed',seed,'first ramp',start.toFixed(2),'ramp seconds',(rampTicks/90).toFixed(2),'tube seconds',(barrel/90).toFixed(2),'sidewash',peak.toFixed(2));
}
// All sampled swells can also be deliberately trimmed into a hollow section.
for(const seed of seeds){
 const r=create('wedge',0,seed);let tube=0;
 for(let i=0;i<12*90;i++){step(r,{steer:i>=70&&i<150?-.42:0},1/90);if(r.crash)break;if(r.inTube)tube+=1/90;}
 assert.ok(!r.crash&&tube>2,'reachable barrel on seeded wave '+seed);
}
assert.ok(Math.max(...times)-Math.min(...times)>.35,'timing must vary');
assert.ok(Math.max(...ramps)-Math.min(...ramps)>20,'sections differ in duration');
assert.ok(Math.max(...rebound)-Math.min(...rebound)>.12,'sidewash energy varies');
console.log('Distinct seeded packet timing, amplitude and playable physical rides');
