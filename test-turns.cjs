const assert=require('node:assert/strict');
const {create,step}=require('./ride');
const {Ocean}=require('./ocean');
function firstAir(carve){
 const r=create('wedge');let peak=0,launch=0,speed=0,done=false;
 while(r.t<6){
   const t=r.t,steer=carve?(t>.33&&t<.69?.68:t>=.69&&t<1.85&&!r.air?-1:0):0;
   const tap=(!r.air&&r.ramp>=0&&(!carve||t>1.15))||(r.air>.15&&!r.roll);
   const was=r.air;step(r,{steer,lip:tap},1/90);
   if(!was&&r.air){launch=r.launch;speed=r.speed;}
   peak=Math.max(peak,r.height);
   assert.ok(!r.crash);
   if(was&&!r.air){assert.match(r.event,/INVERT/);done=true;break;}
 }
 assert.ok(done);return {peak,launch,speed};
}
const trim=firstAir(false),bottom=firstAir(true);
assert.ok(bottom.speed>trim.speed+.6);
assert.ok(bottom.launch>trim.launch+1.1);
assert.ok(bottom.peak>trim.peak+.65);
console.log('First wedge air, straight trim vs bottom turn',trim,bottom);
const r=create('wedge');let minVz=99,maxAngle=0,maxSpeed=0,cutback=false;
for(let i=0;i<320;i++){
 const steer=i>=22&&i<65?.58:i>=65&&i<135?-.90:i>=135&&i<210?1:0;
 step(r,{steer},1/90);
 minVz=Math.min(minVz,r.vz);maxAngle=Math.max(maxAngle,Math.atan2(r.vx,r.vz));
 maxSpeed=Math.max(maxSpeed,r.speed);
 if(r.event.includes('CUTBACK'))cutback=true;
 assert.ok(!r.crash);
}
assert.ok(minVz<0&&maxAngle>Math.PI/2,'board physically carves back toward the pocket');
assert.ok(maxSpeed>10.7&&cutback&&r.vz>8,'bottom turn accelerates and cutback recovers downline');
console.log('Bottom turn peak speed',maxSpeed.toFixed(2),'m/s; cutback heading',(maxAngle*180/Math.PI).toFixed(0),'deg; reverse downline speed',minVz.toFixed(2));
const sea=new Ocean('wedge'),open=new Ocean('wedge',0,false);
sea.advance(4.5);open.advance(4.5);
const collision=sea.lip(39),noWall=open.lip(39);
assert.ok(collision.wedge>.6&&noWall.wedge<.1);
assert.ok(collision.reach>noWall.reach+1&&collision.b>noWall.b);
console.log('Collision barrel reach with rock vs absorbing shore',collision.reach.toFixed(2),noWall.reach.toFixed(2));
