// Re-run the stored reference using only player controls and physical geometry.
// No control tuning, guide, artificial impulse, or position correction.
const fs=require('fs'),zlib=require('zlib'),a=require('node:assert/strict'),Line=require('./ride');global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.4);
const stem=process.argv[2]||'aframe-sidewash',base='wave-assets/cfd/'+stem;
const read=p=>{let b=zlib.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
const d=C.decodeBundle(read(base+'.cfd.gz'));if(process.env.META)Object.assign(d,JSON.parse(fs.readFileSync(process.env.META)));d.swell='aframe';d.recording=stem;C.decodeLook(read(base+'-look.gz'),d);
const v=d.validationRoute,expected=d.rampGuide,spawn=d.spawn;a.ok(v&&expected&&spawn);
delete d.rampControl;delete d.rampGuide;delete d.bufferedRampGuide;
const r=C.bindRide(Line.startRide('wedge',0,44),d,spawn);r.sea.disableRampGuide=true;
let air=false,land=false,peak=0,open=0,firstOpen=0,diag,points=[];
for(let i=0;i<1250&&!r.crash&&!r.ended&&r.phase!=='wash';i++){
 const t=r.rideTime||0,q=t-(v.start??.25),drive=v.go?{up:true,boost:true}:{};let c=drive;
 if(!air&&v.hold!=null&&(t>=v.hold&&r.phase==='ride'||v.hold===0&&r.phase!=='ride'))c={...c,lipHeld:true,railAnalog:-.9,back:true};
 if(!air&&v.pump!=null){
  if(q>=0&&q<v.pump*.75)c=q%.75<.35?{...c,railAnalog:.5,downFace:true,up:true}:{...c,railAnalog:-.9,back:true};
  else if(!v.coast&&q>=v.pump*.75&&firstOpen&&t>=firstOpen+(v.delay??.1))c={...c,railAnalog:-.9,back:true,lipHeld:true};
 }
 if(r.phase==='ride'&&!r.air){
  if(r.openShoulder&&!firstOpen)firstOpen=t;
  if(r.inTube&&r.sea.forwardOpenAt(r.x,r.z))open+=1/90;
  if(i%3===0)points.push([r.sea.time/C.timeScale,C.rawX(r.x),C.rawZ(r.z),r.vx*C.timeScale/C.scale,r.vz*C.timeScale/C.scale].map(v=>+v.toFixed(7)));
 }
 const y=r.y,was=r.air;Line.step(r,c,1/90);
 if(!was&&r.air){air=true;diag=r.launchDiagnostics;a.ok(Math.abs(r.y-y)<.01);}
 if(was&&!r.air&&!r.crash){land=true;break;}
 peak=Math.max(peak,r.height||0);
}
a.ok(air&&land&&!r.crash&&peak>1.8&&open>1);
a.ok(diag.aperture<.65&&diag.contactRise>2.1&&diag.rise>2.4&&(diag.faceRamp||diag.wedgeRamp));
const p=[C.rawX(r.x),C.rawZ(r.z)];a.ok(p[0]>=d.bounds[0]&&p[0]<=d.bounds[1]&&p[1]>=d.bounds[2]&&p[1]<=d.bounds[3]&&r.sea.time/C.timeScale<d.frames.at(-1).time-.03);
const str=JSON.stringify([d.bounds,d.spawn,d.wall,d.frames.map(f=>[f.frame,f.time,f.verts,f.tris,f.peak])]);let h=2166136261;for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619);
a.equal((h>>>0).toString(16),expected.signature);a.deepEqual(points,expected.points);
console.log({independent:true,peak,open,landing:p,time:r.sea.time/C.timeScale,points:points.length});
