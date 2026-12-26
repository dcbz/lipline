const assert=require('node:assert/strict'),{create,step}=require('./ride'),{Ocean}=require('./ocean'),dt=1/90;
function attempt(launch){
 const r=create('wedge');let lowest=99,high=-99,contact=false,air=false,fromLip=false,launchOff=0,releaseSpeed=0,peak=0,land='',lowY=0;
 for(let i=0;i<420;i++){
  const steer=r.air?0:i>=30&&i<62?.68:i>=62&&i<165?-1:0;
  const lip=launch&&(i===110||(r.air>.15&&!r.roll));
  let was=r.air;
  step(r,{steer,lip},dt);
  const l=r.sea.lip(r.z),off=r.x-l.x;
  if(!r.air&&!r.crash){lowest=Math.min(lowest,off);assert.ok(off>=l.contact-.002,'never ride across the lip onto roof');}
  if(i===62)lowY=r.y;
  if(r.lipContact){contact=true;high=Math.max(high,r.y);}
  if(!was&&r.air){air=true;fromLip=r.fromLip;launchOff=r.launchOff;releaseSpeed=r.launch;}
  peak=Math.max(peak,r.height);if(was&&!r.air){land=r.event;break;}
  if(r.crash)break;
 }
 return {lowest,high,lowY,contact,air,fromLip,launchOff,releaseSpeed,peak,land,crash:r.crash};
}
const dry=attempt(false),jump=attempt(true);
console.log('No launch/press LIP on bottom turn',dry,jump);
assert.ok(dry.contact&&!dry.air&&dry.lowest>=1.758&&dry.high>dry.lowY+.8);
assert.ok(jump.air&&jump.fromLip&&jump.launchOff<2.10&&jump.releaseSpeed>7.5&&jump.peak>2.4&&!jump.crash);
assert.match(jump.land,/INVERT/);
const ocean=new Ocean('wedge');ocean.advance(2.4);
const behind=16.4,ahead=34.5,b=ocean.lip(behind),a=ocean.lip(ahead);
const flats=ocean.at(ocean.foam,b.x+6,behind),clear=ocean.at(ocean.foam,a.x+6,ahead);
console.log('Flats whitewater vs open shoulder',flats.toFixed(2),clear.toFixed(2));
assert.ok(flats>.7&&clear<.1);
