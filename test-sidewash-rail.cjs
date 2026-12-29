const fs=require('fs'),zlib=require('zlib'),Line=require('./ride'),assert=require('node:assert/strict');global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.4);
const stem=process.argv[2]||'aframe-sidewash';
const b=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/'+stem+'.cfd.gz'));const d=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell='aframe';if(process.env.META){const m=JSON.parse(fs.readFileSync(process.env.META));Object.assign(d,{spawn:m.spawn,rampControl:m.rampControl,rampGuide:m.rampGuide,bufferedRampGuide:m.bufferedRampGuide,validationRoute:m.validationRoute});}d.recording=stem;
const a=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/'+stem+'-look.gz'));C.decodeLook(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength),d);

const patterns=[];
for(const go of [false,true]){
 const drive=go?{up:true,boost:true}:{};
 patterns.push(['neutral'+go,t=>drive]);
 for(const axis of [-.9,-.7,-.45,-.25,.2,.35,.5]){
  const c={railAnalog:axis,...drive,...(axis<-.22?{back:true}:{}),...(axis>.22?{downFace:true,up:true}:{})};
  for(const start of [.25,1.0,1.8,2.6])for(const dur of [.35,.8,1.6]){
   patterns.push(['rail '+axis+' '+start+' '+dur+' go'+go,t=>t>=start&&t<start+dur?c:drive]);
  }
 }
 for(const axis of [-1,-.7,-.4,.4,.7,1]){
  const c={steer:axis,...drive};
  for(const start of [.25,1.0,1.8,2.6])for(const dur of [.35,.8,1.6])patterns.push(['steer '+axis+' '+start+' '+dur+' go'+go,t=>t>=start&&t<start+dur?c:drive]);
 }
 for(const start of [.15,.5,1.0])for(const down of [.2,.35,.6])for(const up of [.25,.5]){
  patterns.push(['pump '+start+' '+down+' '+up+' go'+go,t=>{const q=t-start;if(q<0||q>3*(down+up))return drive;return q%(down+up)<down?{...drive,railAnalog:.5,downFace:true,up:true}:{...drive,railAnalog:-.9,back:true}}]);
 }
}
let total=0,crashes=0,maxVerticalStep=0,cleanPumps=0,physicalWipes=0;
const outcomes=new Map();
function run(controls){
 const r=C.bindRide(Line.startRide('wedge',0,44),d);let largestStep=0;
 for(let i=0;i<1200&&!r.crash&&!r.ended;i++){
   const y=r.y,wasRide=r.phase==='ride'&&!r.air;
   Line.step(r,controls(r.rideTime),1/90);
   if(wasRide&&r.phase==='ride'&&!r.air&&!r.crash)largestStep=Math.max(largestStep,Math.abs(r.y-y));
 }
 assert.ok(r.ended||r.crash,'ride must finish');
 return {r,largestStep};
}
for(const [name,control] of patterns){
 const {r,largestStep}=run(control);total++;crashes+=!!r.crash;maxVerticalStep=Math.max(maxVerticalStep,largestStep);
 if(name.startsWith('pump')&&!r.crash)cleanPumps++;
 if(r.crash&&r.reason==='CAUGHT BY THE LIP'&&r.wipeBoard?.vy>5)physicalWipes++;
 outcomes.set(name,{crash:r.crash,ride:r.rideTime,score:r.points});
}
console.log({stem,total,crashes,clean:total-crashes,cleanPumps,maxVerticalStep,physicalWipes});
assert.equal(total,350);assert.ok(crashes<=60,{total,crashes});assert.ok(cleanPumps>=32);assert.ok(maxVerticalStep<.25);
for(const m of ['neutralfalse','neutraltrue'])assert.equal(outcomes.get(m).crash,0);
assert.ok(physicalWipes>0,'physical lip collision must still eject the board');
console.log({stem,total,crashes,clean:total-crashes,cleanPumps,maxVerticalStep,physicalWipes});
