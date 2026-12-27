const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib'),Line=require('./ride');global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.2);
for(const stem of ['peak','reef']){
 const b=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/'+stem+'.cfd.gz')),d=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell=stem;let clean=0,popped=0,actualCollapse=0,slides=0,results=[];
 for(const start of stem==='peak'?[.3,.65,1.0,1.4]:[.5,1,1.5,2,2.6,3.2,3.8])for(const steer of [-.25,.25,-.5,.5,-.8,.8]){
  const r=C.bindRide(Line.startRide('wedge'),d);let jump=0,slide=0;
  for(let i=0;i<1000;i++){
   const t=r.rideTime,s=t>=start&&t<start+.45?steer:0,old=r.y,oldPhase=r.phase;
   Line.step(r,{steer:s},1/90);
   if(r.phase==='ride'&&oldPhase==='ride'&&!r.air)jump=Math.max(jump,Math.abs(r.y-old));
   slide+=!!r.railSlide;
   if(r.crash||r.phase==='wash'||r.ended)break;
  }
  clean+=r.phase==='wash';popped+=jump>.65;actualCollapse+=r.reason==='CAUGHT BY THE LIP';slides+=slide;
  results.push({start,steer,ride:r.rideTime,reason:r.reason,phase:r.phase,slide,jump});
 }
 if(stem==='reef')assert.ok(clean>=40&&popped===0,JSON.stringify({clean,popped,actualCollapse}));else assert.ok(clean>=20&&popped===0,JSON.stringify({clean,popped,actualCollapse}));
 console.log(stem,{clean,total:results.length,popped,actualCollapse,slides,meanRide:results.reduce((s,r)=>s+r.ride,0)/results.length});
}
