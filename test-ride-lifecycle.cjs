const assert=require('node:assert/strict'),L=require('./ride'),dt=1/90;
const {rampPilot}=require('./test-ramp-pilot.cjs');
function run(seed,mode){
 const r=L.startRide('wedge',0,seed),pilot=rampPilot(mode==='closeout'?'closeout':'wedge');let phases=[],start=false,trick=false,peak=0,depth=0,separation=0,minFoam=1,preWash=0,endSpeed=0,firstRamp=-1,apex=0,firstRide=0,entered=0,resurface=false,landing='';
 for(let i=0;i<1700;i++){
   const c={};
   if(mode==='brake')c.back=true;
   if(r.phase==='ride'){
     if(mode==='lip')c.steer=-1;
     if(mode==='flats')c.steer=1;
     if(['early','late','reverse','closeout'].includes(mode)){
       if(!r.air&&!start)pilot(r,c);
       if(r.air&&!trick&&r.air>(mode==='late'?.96:.15)){c.airTrick=mode==='closeout'?'invert':mode==='reverse'?'reverse':'forward';trick=true;}
     }
   }
   if(r.phase==='wash'){c.steer=i%2?1:-1;c.lip=c.legs=true;}
   L.step(r,c,dt);if(r.air)start=true;
   assert.ok([r.x,r.y,r.z,r.vx,r.vz,r.speed].every(Number.isFinite));
   if(phases.at(-1)!==r.phase){phases.push(r.phase);if(r.phase==='ride')firstRide=r.t;if(r.phase==='wash'){entered=r.t;preWash=r.z;}}
   if(r.phase==='ride'&&r.ramp>=0&&firstRamp<0)firstRamp=r.t;
   if(r.air)apex=Math.max(apex,r.height);
   if(r.event.includes('360')||r.event.includes('INVERT'))landing=r.event;
   if(r.phase==='wash'){assert.ok(!r.air&&!r.surfaceSpinning&&r.vz>0,'terminal runout cannot carve away or re-launch');minFoam=Math.min(minFoam,r.sea.sample(r.x,r.z).white);endSpeed=r.speed;}
   if(r.crash){
     const b=r.wipeBoard;assert.ok(b&&[b.x,b.y,b.z,b.rx,b.ry,b.rz].every(Number.isFinite));
     peak=Math.max(peak,b.y-r.sea.height(b.x,b.z));
     depth=Math.max(depth,r.sea.height(r.x,r.z)-r.y);
     separation=Math.max(separation,Math.hypot(b.x-r.x,b.y-r.y,b.z-r.z));
     if(r.crash>1.85&&r.y>=r.sea.height(r.x,r.z)-.20)resurface=true;
   }
   if(r.ended)break;
 }
 assert.ok(r.ended,'heat wave eventually advances');
 return {phases,firstRide,firstRamp,entered,apex,landing,reason:r.reason,peak,depth,separation,resurface,minFoam,endSpeed,runoutDistance:r.z-preWash,duration:r.t,points:r.points};
}
for(const seed of [0,1,8,27,88,1024,65535]){
 const r=run(seed,'neutral');
 assert.deepEqual(r.phases,['paddle','drop','ride','wash']);assert.ok(r.firstRide>1.3&&r.firstRide<2.6&&r.firstRamp>r.firstRide&&r.minFoam>.75&&r.endSpeed<6.5&&r.runoutDistance>3);
 console.log('seed',seed,'drop',r.firstRide.toFixed(2),'first launch',r.firstRamp.toFixed(2),'end',r.duration.toFixed(2));
}
for(const mode of ['brake','lip','flats','late']){
 const r=run(0,mode);console.log(mode,r.reason,'board',r.peak.toFixed(2),'dunk',r.depth.toFixed(2),'separation',r.separation.toFixed(2),'resurfaced',r.resurface);
 assert.ok(r.reason&&r.peak>(mode==='brake'?.65:1.0)&&r.depth>.8&&r.separation>2&&r.resurface);
}
for(const mode of ['early','reverse','closeout']){
 const r=run(0,mode);console.log(mode,r.landing,r.apex.toFixed(2),r.phases);assert.match(r.landing,mode==='closeout'?/CLOSEOUT INVERT/:mode==='reverse'?/REVERSE 360/:/FORWARD 360/);assert.ok(!r.reason&&r.apex>1&&r.phases.includes('wash'));
}
