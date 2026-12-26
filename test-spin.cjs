const assert=require('node:assert/strict');
const {create,step}=require('./ride');
const dt=1/90;
for(const direction of [-1,1]){
  const r=create('wedge');let began=false,completed=false,peak=0,yaw=0,cue='';
  for(let i=0;i<245;i++){
    step(r,{steer:i>=40&&i<95?direction*.85:0,legsTap:i===95},dt);
    if(r.surfaceSpinning){began=true; assert.equal(Math.sign(r.surfaceAngle),direction);yaw=Math.max(yaw,Math.abs(r.surfaceAngle));}
    if(began&&!r.surfaceSpinning&&!completed){completed=true;cue=r.event;}
    peak=Math.max(peak,r.legs);
    assert.equal(r.air,0);assert.ok(!r.crash);assert.equal(r.y,r.sea.height(r.x,r.z));
  }
  assert.ok(began&&completed&&yaw>6&&peak>.95&&r.legs<.02);assert.ok(cue.startsWith(direction<0?"FORWARD 360":"REVERSE 360"));
  console.log(direction<0?'forward':'reverse','yaw',yaw.toFixed(2),'lift',peak.toFixed(2),cue);
}
const straight=create('wedge');
for(let i=0;i<160;i++){step(straight,{legs:i>=5&&i<70,legsTap:i===5},dt);assert.ok(!straight.surfaceSpinning);}
assert.ok(straight.legs<.02);
const carve=create('wedge');
for(let i=0;i<140;i++){step(carve,{steer:i<50?.8:0},dt);assert.ok(!carve.surfaceSpinning);}
const held=create('wedge');let spins=0,was=false;
for(let i=0;i<260;i++){step(held,{steer:i<120?.8:0,legs:i>=55},dt);if(held.surfaceSpinning&&!was)spins++;was=held.surfaceSpinning;}
assert.equal(spins,1);
console.log('Carve then tuck, two-way 360, no spin from lift alone, no repeat while held OK');
