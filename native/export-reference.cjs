// Produce a native replay and contact fixtures from the exact approved game.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.argv[2]||path.join(__dirname,'Generated');fs.mkdirSync(out,{recursive:true});
global.Surf=require(root+'/ocean');const C=require(root+'/cfd-wave'),Line=require(root+'/ride');C.configureScale(2.4);
const stem=root+'/wave-assets/cfd/aframe-multi',read=f=>{const b=zlib.gunzipSync(fs.readFileSync(f));return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};
const d=C.decodeBundle(read(stem+'.cfd.gz'));C.decodeLook(read(stem+'-look.gz'),d);d.recording='aframe-multi';d.swell='aframe';C.activate(d);
const r=C.bindRide(Line.startRide('wedge',0,44),d),frames=[],fixtures=[];
let trick=false,landed=false,contacts=0,open=0,priorAir=0;
for(let i=0;i<1100&&!r.crash&&!r.ended&&!landed;i++){
 const t=r.rideTime,ctrl={up:true,boost:true,steer:0,lipHeld:t>=1.8&&!r.air&&!r.launchDiagnostics};
 if(t>=1.8&&t<1.8112)ctrl.lip=true;
 if(r.air){if(r.air>.085&&!trick){ctrl.lip=true;ctrl.lipHeld=true;trick=true;}if(trick&&r.air<=.43)ctrl.lipHeld=true;}
 priorAir=r.air;Line.step(r,ctrl,1/90);if(priorAir&&!r.air)landed=true;
 frames.push({time:r.t,waveTime:r.sea.time,x:r.x,y:r.y,z:r.z,yaw:Math.atan2(r.vx,r.vz)+(r.surfaceAngle||0)+(r.airYaw||0),bank:r.angle,pitch:r.airPitch||0,trick:r.airTrick,progress:r.trickProgress,air:r.air,points:r.points});
 if(i%3===0){
 const f=r.sea.frame,n=d.frames.indexOf(f),contact=C.contactExact(d,f,r.x,r.z),flow=C.velocity(f,r.x,r.z);
 if(contact){contacts++;if(contact.aperture>.9)open++;}
 fixtures.push({frame:n,x:r.x,z:r.z,contact:contact?{valid:true,...contact}:{valid:false},flow});
 }
}
assert(landed&&!r.crash&&r.event.includes('INVERT')&&open>5);
// Additional deterministic coverage throughout the entire physical capture,
// including points outside the bounds and multiple crossings in the roof.
let seed=0x4c49504c;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
for(let i=0;i<512;i++){
 const n=Math.floor(rnd()*d.frames.length),f=d.frames[n],b=d.bounds;
 const x=C.worldX(b[0]-.35+rnd()*(b[1]-b[0]+.7)),z=C.worldZ(b[2]-.35+rnd()*(b[3]-b[2]+.7));
 const contact=C.contactExact(d,f,x,z),flow=C.velocity(f,x,z);
 if(contact){contacts++;if(contact.aperture>.9)open++;}
 fixtures.push({frame:n,x,z,contact:contact?{valid:true,...contact}:{valid:false},flow});
}
fs.writeFileSync(path.join(out,'golden-replay.json'),JSON.stringify({recording:'aframe-multi',scale:2.4,frames}));
fs.writeFileSync(path.join(out,'contact-fixtures.json'),JSON.stringify({recording:'aframe-multi',fixtures}));
console.log(frames.length,'replay frames,',fixtures.length,'queries,',contacts,'contacts,',open,'genuine hollow crossings,',r.event);
