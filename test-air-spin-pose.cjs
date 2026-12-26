const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
vm.runInContext(fs.readFileSync(__dirname+'/surfer.js','utf8')+'\nthis.rig=buildSurfer;',env);
for(const type of ['forward','reverse']){
 const r=Line.create('wedge'),pose=env.rig(new THREE.Scene()),h=pose.root.userData.human;
 const at=n=>h.rest[n].bone.position.clone();let entry,peak,exit,jump=0,prev=null;
 for(let i=0;i<=90;i++){
   const p=i/90,arc=Math.pow(Math.sin(Math.PI*p),.82),ease=p*p*(3-2*p);
   r.t+=1/90;r.air=.2+i/90;r.airTrick=type;r.trickProgress=p;r.airStyle=.4+.18*arc;r.airYaw=(type==='forward'?-1:1)*2*Math.PI*ease;r.angle=.49*arc;r.airPitch=.2*arc;r.vy=5-10*p;
   pose(r,0,0,0);
   const hip=at('pelvis'),chest=at('spine_03'),ankles=['l','r'].map(s=>at('foot_'+s));
   const knees=['l','r'].map(s=>at('calf_'+s)),hips=['l','r'].map(s=>at('thigh_'+s));
   const hinge=knees.map((k,j)=>{const a=k.clone().sub(hips[j]).normalize(),b=ankles[j].clone().sub(k).normalize();return {y:k.y-hips[j].y,z:k.z-hips[j].z,flex:a.angleTo(b)*180/Math.PI,sign:a.cross(b).x}});
   const m={hinge,height:ankles.reduce((a,v)=>a+v.y,0)/2,back:ankles.reduce((a,v)=>a+v.z,0)/2,arch:chest.y-hip.y};
   if(i===0)entry=m;if(i===45)peak=m;if(i===90)exit=m;
   const now=['calf_l','calf_r','foot_l','foot_r','pelvis','spine_03'].map(at);
   if(prev)now.forEach((v,j)=>jump=Math.max(jump,v.distanceTo(prev[j])));
   prev=now;
 }
 console.log(type,{entry,peak,exit,jump});
 assert.ok(peak.height>entry.height+.17&&peak.back>entry.back+.18&&peak.arch>entry.arch+.045,'air spin pulls up both fins, knees and chest');
 assert.ok(peak.hinge.every(k=>k.y<.06&&k.z<-.30&&k.flex>75&&k.flex<130&&k.sign>.70),'anatomical backward knee hinge, thigh trailing instead of lifting knees forward');
 assert.ok(Math.abs(exit.height-entry.height)<.18&&jump<.13,'smooth extension into landing');
}
