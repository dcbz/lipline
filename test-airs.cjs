const assert=require('node:assert/strict');
const {create,step}=require('./ride');
const {Ocean}=require('./ocean');
const dt=1/90;
const {rampPilot}=require('./test-ramp-pilot.cjs');
function wash(wall){
 const r=create('wedge');r.sea=new Ocean('wedge',0,wall);r.y=r.sea.height(r.x,r.z);
 let drive=0,speed=0;
 for(let i=0;i<500;i++){step(r,{},dt);drive=Math.max(drive,r.washDrive);speed=Math.max(speed,r.speed);assert.ok(!r.crash);}
 return {drive,speed};
}
const reflected=wash(true),absorbed=wash(false);
assert.ok(reflected.drive>.8&&absorbed.drive<.1);
assert.ok(reflected.speed>absorbed.speed+1.0);
console.log('Sidewash speed',reflected.speed.toFixed(2),'m/s versus wall off',absorbed.speed.toFixed(2));
function air(trick){
 const r=create('wedge'),pilot=rampPilot();let started=false,selected=false,roll=0,yaw=0,sign=0,up=-1,firstX,dx=0,land='',maxJump=0,previousRoll=0;
 while(r.t<6&&!r.crash){
  const was=r.air,c=!r.air&&!started?pilot(r,{}):{steer:0};
  if(r.air>.16&&!selected&&trick!=='none'){
    c.lip=trick!=='roll';c.legsTap=trick==='roll';
    c.steer=trick==='forward'?-1:trick==='reverse'?1:0;
    selected=true;
  }
  step(r,c,dt);
  if(!was&&r.air){firstX=r.x;started=true;assert.ok(r.launchVx>1);}
  if(r.air){
    roll=Math.max(roll,Math.abs(r.angle));if(Math.abs(r.airYaw)>yaw){yaw=Math.abs(r.airYaw);sign=Math.sign(r.airYaw);}
    up=Math.max(up,-Math.cos(r.angle)*Math.cos(r.airPitch));
    dx=r.x-firstX;
    const delta=Math.abs(Math.atan2(Math.sin(r.angle-previousRoll),Math.cos(r.angle-previousRoll)));
    if(was)maxJump=Math.max(maxJump,delta);previousRoll=r.angle;
  }
  if(was&&!r.air){land=r.event;break;}
 }
 assert.ok(started&&!r.crash&&land&&dx>1.0,'travels shoreward and lands cleanly');
 assert.ok(maxJump<.55,'no discontinuous roll jump');
 return {roll,yaw,sign,up,dx,land};
}
const inverted=air('invert'),fwd=air('forward'),rev=air('reverse'),roll=air('roll'),none=air('none');
assert.match(inverted.land,/^INVERT/);assert.ok(inverted.roll>2.6&&inverted.roll<3.2&&inverted.up>.8);
assert.match(fwd.land,/^AIR FORWARD 360/);assert.ok(fwd.yaw>6.1&&fwd.sign<0&&fwd.roll<1.5);
assert.match(rev.land,/^AIR REVERSE 360/);assert.ok(rev.yaw>6.1&&rev.sign>0&&rev.roll<1.5);
assert.match(roll.land,/^BARREL ROLL/);assert.ok(roll.roll>6.1&&roll.yaw<.5);
assert.match(none.land,/^WEDGE AIR/);assert.ok(none.up>.15&&none.roll<2.1);
console.log({inverted,fwd,rev,roll,none});
