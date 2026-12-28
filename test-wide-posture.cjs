const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),zlib=require('zlib'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
global.Surf=Surf;const C=require('./cfd-wave');C.configureScale(2.4);
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync('rider-human.js','utf8'),env);
vm.runInContext(fs.readFileSync(process.env.POSE_SOURCE||'surfer.js','utf8')+'\nthis.rig=buildSurfer;',env);
const get=p=>{const b=zlib.gunzipSync(fs.readFileSync('wave-assets/cfd/'+p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
const d=C.decodeBundle(get('aframe-107.cfd.gz'));d.swell='aframe';C.decodeLook(get('aframe-107-look.gz'),d);
for(const mode of ['neutral','pump','air']){
 const r=C.bindRide(Line.startRide('wedge',0,12345),d),pose=env.rig(new THREE.Scene()),h=pose.root.userData.human;
 let minArch=Infinity,maxArch=-Infinity,head=0,minPelvis=999,maxPelvis=-999,maxGrip=0,maxStep=0,prev=null,frames=0,open=0,air=false,rows=[],maxChest=0,trimSamples=[],strokes={down:[],up:[]};
 const p=n=>h.rest[n].bone.position.clone();
 for(let i=0;i<1400&&!r.crash&&!r.ended;i++){
  const t=r.rideTime,q=t-.2;let inp={};
  if(mode!=='neutral'&&!air){if(r.openShoulder&&!open)open=t;if(q>=0&&q<3*.75)inp=q%.75<.35?{railAnalog:.5,downFace:true,up:true}:{railAnalog:-.9,back:true};else if(mode==='air'&&open&&t>=open+.35)inp={railAnalog:-.9,back:true,lipHeld:true};}
  Line.step(r,inp,1/90);if(r.air)air=true;
  const a=r.sea.sample(r.x,r.z),yaw=Math.atan2(r.vx,r.vz);pose(r,r.air?Math.atan2(r.vy,r.speed):Math.atan(a.sz)*.6,r.air?0:-Math.atan(a.sx)*.55+r.railLoad*.5,yaw);
  if(r.phase==='ride'&&!r.air){
    const pelvis=p('pelvis'),chest=p('spine_03'),hd=p('head');
    minArch=Math.min(minArch,chest.y-pelvis.y);maxArch=Math.max(maxArch,chest.y-pelvis.y);maxChest=Math.max(maxChest,chest.y);minPelvis=Math.min(minPelvis,pelvis.y);maxPelvis=Math.max(maxPelvis,pelvis.y);head=Math.max(head,hd.y-pelvis.y);
    const grip=pose.root.userData.pairs.map((pair,j)=>p('hand_'+(pair.side===1?'l':'r')).distanceTo(pair.grip));
    if(r.pumpStroke&&r.pumpStrokeAge>.15){
      const k=r.pumpStroke>0?'down':'up';
      strokes[k].push({arch:chest.y-pelvis.y,lead:p('hand_l').z,trail:p('hand_r').z,hi:pelvis.y});
    }
    if(mode==='neutral'&&r.inTube&&r.sea.aperture(r.x,r.z)>2.3&&r.rideTime>1.35){
      const l=p('foot_l').y-p('calf_l').y,rr=p('foot_r').y-p('calf_r').y;
      trimSamples.push([l,rr]);
    }
    maxGrip=Math.max(maxGrip,...grip);
    const cur=['pelvis','spine_03','head','upperarm_l','upperarm_r','lowerarm_l','lowerarm_r','hand_l','hand_r','calf_l','calf_r','foot_l','foot_r'].map(p);
    if(prev)cur.forEach((v,j)=>{maxStep=Math.max(maxStep,v.distanceTo(prev[j]))});prev=cur;frames++;
    if(i%9===0)rows.push({t:+r.rideTime.toFixed(2),tube:r.inTube,stroke:r.pumpStroke||0,load:+r.railLoad.toFixed(2),arch:+(chest.y-pelvis.y).toFixed(3),head:+(hd.y-pelvis.y).toFixed(3),pelvis:+pelvis.y.toFixed(3),grip:+Math.max(...grip).toFixed(3)});
  }else prev=null;
 }
 const avg=a=>a.length?Object.fromEntries(Object.keys(a[0]).map(k=>[k,a.reduce((s,x)=>s+x[k],0)/a.length])):null;
 const phases={down:avg(strokes.down),up:avg(strokes.up)};
 const trim=trimSamples.length?trimSamples.reduce((a,b)=>[a[0]+b[0]/trimSamples.length,a[1]+b[1]/trimSamples.length],[0,0]):null;
 console.log(JSON.stringify({mode,frames,minArch,maxArch,maxChest,head,minPelvis,maxPelvis,maxGrip,maxStep,clean:!r.crash,air,ride:r.rideTime,points:r.points,phases,trim,rows}));
 assert.ok(!r.crash&&frames>350,'approved physical ride remains supported');
 assert.ok(maxGrip<.025&&maxStep<.055,'no broken hand grip or abrupt grounded posture jump');
 const expected={neutral:479.03110888836403,pump:477.6770252252293,air:984.3658517256015};
 assert.ok(Math.abs(r.points-expected[mode])<1e-7,'visual pose cannot change the approved ride score');
 if(!process.env.POSE_SOURCE){
   if(mode==='neutral'){
     assert.ok(minArch>.16&&head>.30&&minPelvis>.15&&maxPelvis<.20,'neutral chest rises with hip support');
     assert.ok(trimSamples.length>30&&trim[0]>.10&&trim[1]>.15,'natural raised fins in a genuine open barrel');
   }
   else{assert.ok(maxArch>.19&&head>.34,'climbing pump extends the arched chest');assert.ok(phases.down&&phases.up&&Math.abs(phases.down.trail-phases.up.trail)>.035,'trailing hand slides during the two pump phases');}
 }
}
