// Writes a raw-coordinate steering corridor to stdout only after an
// unassisted ride actually launches off the recorded interface and lands.
// Usage: node wave-assets/cfd/source/generate-ramp-guide.cjs [bundle.gz]
// Generate/validate a new guide independently for each future CFD recording.
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),Line=require(path.join(root,'ride.js'));
global.Surf=require(path.join(root,'ocean.js'));
const CFD=require(path.join(root,'cfd-wave.js'));CFD.configureScale(2.4);
const file=process.argv[2]||path.join(root,'wave-assets/cfd/aframe.cfd.gz');
const b=zlib.gunzipSync(fs.readFileSync(file));
const data=CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));data.swell='aframe';
assert.ok(data.trackIncident&&data.validationRoute&&data.spawn,'A measured, validated wave and spawn are required');
const r=CFD.bindRide(Line.startRide('wedge'),data,{});
r.sea.disableRampGuide=true;
const {escape,climb}=data.validationRoute,points=[];
let air=false,peak=0,landed=false;
for(let i=0;i<1200;i++){
  const t=r.rideTime;
  if(r.phase==='ride'&&!air){
    points.push([r.sea.time/CFD.timeScale,CFD.rawX(r.x),CFD.rawZ(r.z),
      r.vx*CFD.timeScale/CFD.scale,r.vz*CFD.timeScale/CFD.scale].map(n=>+n.toFixed(7)));
  }
  const input=air||t<escape?{}:t<climb?{railAnalog:.5,up:true,boost:true}:{railAnalog:-.9,up:true,boost:true,lipHeld:true};
  Line.step(r,input,1/90);
  if(r.air&&!air){air=true;const d=r.launchDiagnostics;assert.ok(d?.contactRise>2.1&&d.rise>2.4&&(d.faceRamp||d.wedgeRamp));}
  peak=Math.max(peak,r.height||0);
  if(air&&!r.air){landed=!r.crash&&/AIR/.test(r.event);break;}
  if(r.crash||r.ended)break;
}
assert.ok(air&&landed&&peak>1.5,'The unassisted reference must land a genuine air');
const str=JSON.stringify([data.bounds,data.spawn,data.wall,data.frames.map(f=>[f.frame,f.time,f.verts,f.tris,f.peak])]);
let h=2166136261;for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619);
console.log('// Generated from a supported ride of the actual recorded A-frame.\nconst CFDRampGuide = Object.freeze({\n  signature: "'+(h>>>0).toString(16)+'",\n  points: [\n'+points.filter((_,i)=>i%3===0).map(p=>'    '+JSON.stringify(p)).join(',\n')+'\n  ]\n});\nif(typeof module!=="undefined")module.exports=CFDRampGuide;');
