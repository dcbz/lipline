const fs=require('fs'),zlib=require('zlib'),assert=require('node:assert/strict'),Line=require('./ride');
global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.4);
const stems=process.argv.slice(2).length?process.argv.slice(2):['aframe-hi','aframe-hero','aframe-107','aframe-1035'];
function run(d,p){
 const r=C.bindRide(Line.startRide('wedge',0,44),d);let maxPeak=0,air=false,land=false,pumps=0,tube=0,minGap=20,open=0,drive=0,side=0,flow=0,sideX=0,launched=0,trace=[];
 for(let i=0;i<1300&&!r.crash&&!r.ended&&r.phase!=='wash';i++){
   const t=r.rideTime;let c=p.go?{up:true,boost:true}:{};
   const active=r.phase==='ride'&&t>=p.at&&(!p.released||t<p.at+p.released)||p.at===0&&r.phase!=='ride';
   if(!air&&active){c.lipHeld=true;c.lip=t<p.at+.012;if(p.axis<0){c.railAnalog=p.axis;c.back=true;}}
   if(!air&&p.pump&&t>=.25&&t<p.at){let q=t-.25;c=q%.75<.35?{...c,railAnalog:.5,up:true,downFace:true}:{...c,railAnalog:-.9,back:true};}
   if(r.phase==='ride'&&!r.air){const w=r.sea.sample(r.x,r.z);drive+=r.washDrive/90;flow+=w.uz/90;sideX+=w.ux/90;side=Math.max(side,r.washDrive);if(r.inTube){tube+=1/90;minGap=Math.min(minGap,r.sea.aperture(r.x,r.z));}if(r.openShoulder&&!open)open=t;}
   const y=r.y,wasAir=r.air;Line.step(r,c,1/90);
   if(!wasAir&&r.air){air=true;launched=r.rideTime;if(Math.abs(r.y-y)>.01)throw Error('teleport');}
   if(wasAir&&!r.air&&!r.crash)land=true;
   maxPeak=Math.max(maxPeak,r.height||0);
   if(process.env.TRACE&&i%9===0&&r.phase==='ride')trace.push([+r.rideTime.toFixed(2),+r.x.toFixed(1),+r.z.toFixed(1),+r.speed.toFixed(2),+r.washDrive.toFixed(2),+r.sea.sample(r.x,r.z).uz.toFixed(2),r.cue]);
 }
 return {at:p.at,axis:p.axis,go:p.go,pump:p.pump||false,air,land,clean:!r.crash,peak:+maxPeak.toFixed(2),launch:+launched.toFixed(2),reason:r.reason,tube:+tube.toFixed(2),open:+open.toFixed(2),side:+side.toFixed(2),wash:+drive.toFixed(2),flow:+flow.toFixed(2),sideX:+sideX.toFixed(2),end: {phase:r.phase,foam:r.sea.terminalFoam(r.x,r.z),closure:r.sea.lip(r.z).endFoam,ap:r.sea.aperture(r.x,r.z),rawtime:r.sea.time/C.timeScale,rawx:C.rawX(r.x),rawz:C.rawZ(r.z),dry:r.dryShoulderReady,buffer:r.takeoffBuffered,lip:r.lip},trace:process.env.TRACE?trace:undefined}
}
for(const stem of stems){
 let b=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/'+stem+'.cfd.gz'));let d=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell='aframe';
 let look=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/'+stem+'-look.gz'));C.decodeLook(look.buffer.slice(look.byteOffset,look.byteOffset+look.byteLength),d);
 let rows=[];for(const go of [false,true])for(const axis of [0,-.45,-.9])for(const at of [0,.75,1.5,2.25,3]){if(process.env.AT&&at!==Number(process.env.AT)||process.env.AXIS&&axis!==Number(process.env.AXIS)||process.env.GO&&go!==Boolean(Number(process.env.GO)))continue;rows.push(run(d,{at,axis,go}));}
 for(const t of [1.75,2.5])rows.push(run(d,{at:t,axis:-.9,go:true,pump:true}));
 if(!process.env.AT&&!process.env.AXIS&&!process.env.GO){
   const landed=rows.filter(r=>r.air&&r.land&&r.clean).length;
   const expected={'aframe-hi':32,'aframe-hero':12,'aframe-107':28,'aframe-1035':15}[stem];
   assert.ok(landed>=expected,JSON.stringify({stem,landed,expected}));
   assert.ok(rows.filter(r=>r.clean).length>=({'aframe-hi':32,'aframe-hero':29,'aframe-107':28,'aframe-1035':30}[stem]));
 }
 console.log(stem,JSON.stringify({land:rows.filter(r=>r.air&&r.land&&r.clean).length,air:rows.filter(r=>r.air).length,clean:rows.filter(r=>r.clean).length,total:rows.length,rows}));
}
