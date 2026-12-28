// Record a clean, independently ridden pump-and-air route on the actual
// CFD mesh. The guide is an optional bounded steering aid; it never
// fabricates water, contacts, lift, or rider coordinates.
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),Line=require(path.join(root,'ride.js'));
global.Surf=require(path.join(root,'ocean.js'));const C=require(path.join(root,'cfd-wave.js'));C.configureScale(2.4);
const file=process.argv[2]||path.join(root,'wave-assets/cfd/aframe-hero.cfd.gz');
const decode=p=>{const b=zlib.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
const data=C.decodeBundle(decode(file));data.swell='aframe';data.recording='aframe-hero';C.decodeLook(decode(file.replace(/\.cfd\.gz$/,'-look.gz')),data);
if(process.argv.includes('--buffered')){
 const early=data.bufferedRampGuide;assert.ok(early?.spawn&&early.validationRoute&&early.rampControl,'independently recorded buffered line metadata missing');
 data.spawn=early.spawn;data.validationRoute=early.validationRoute;data.rampControl=early.rampControl;
}
const v=data.validationRoute;assert.ok(v&&data.spawn&&['air','late'].includes(v.mode));
const r=C.bindRide(Line.startRide('wedge',0,v.seed??44),data,data.spawn);r.sea.disableRampGuide=true;
let firstOpen=0,air=false,land=false,peak=0;const points=[];
for(let i=0;i<1400&&!r.ended&&!r.crash;i++){
  if(r.sea.time/C.timeScale>=data.frames.at(-1).time-.065)break;
  const t=r.rideTime,q=t-(v.start??.25),drive=v.go?{up:true,boost:true}:{};
  let input={};
  if(v.mode==='air'){
    input={...drive};
    const n=v.n??1,down=v.down??.35,up=v.up??.4;
    if(q>=0&&q<n*(down+up))input=q%(down+up)<down?{...drive,railAnalog:.5,downFace:true,up:true}:{...drive,railAnalog:-.9,back:true};
    else if(!air&&q>=n*(down+up)&&firstOpen>0&&t>=firstOpen+(v.delay??.1))input={...drive,railAnalog:-.9,back:true,lipHeld:true};
  }else if(!air)input=t<(v.escape??2.4)?(v.go?drive:{}):t<(v.climb??2.9)?{...drive,railAnalog:.5,up:true}:{...drive,railAnalog:-.9,back:true,lipHeld:true};
  if(r.openShoulder&&!firstOpen)firstOpen=t;
  if(r.phase==='ride'&&!r.air&&i%3===0)points.push([r.sea.time/C.timeScale,C.rawX(r.x),C.rawZ(r.z),r.vx*C.timeScale/C.scale,r.vz*C.timeScale/C.scale].map(x=>+x.toFixed(7)));
  const was=r.air;Line.step(r,input,1/90);
  if(!was&&r.air){air=true;assert.ok(r.launchDiagnostics.contactRise>2.1&&r.launchDiagnostics.aperture<.65&&(r.launchDiagnostics.faceRamp||r.launchDiagnostics.wedgeRamp));}
  peak=Math.max(peak,r.height||0);
  if(was&&!r.air&&!r.crash){land=true;break;}
}
assert.ok(air&&land&&!r.crash&&peak>2.1,'Independent measured route must land');
const s=JSON.stringify([data.bounds,data.spawn,data.wall,data.frames.map(f=>[f.frame,f.time,f.verts,f.tris,f.peak])]);let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
console.log(JSON.stringify({signature:(h>>>0).toString(16),points}));
