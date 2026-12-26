const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=__dirname,THREE=require(path.join(root,'three.min')),Surf=require(path.join(root,'ocean')),Line=require(path.join(root,'ride'));
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(path.join(root,'rider-human.js'),'utf8'),env);
vm.runInContext(fs.readFileSync(process.argv[2]||path.join(root,'surfer.js'),'utf8')+'\nthis.rig=buildSurfer;',env);
const scene=new THREE.Scene(),pose=env.rig(scene),r=Line.create('wedge'),human=pose.root.userData.human;
let prev=null,maxGrip=0,maxJump=0,peak=null,entry=null,exit=null,worst;
const pos=n=>human.rest[n].bone.position.clone();
for(let i=0;i<=90;i++){
 const p=i/90;
 r.t+=1/90;r.air=.1+i/90;r.airTrick='invert';r.airStyle=Math.pow(Math.sin(Math.PI*p),.82);r.trickProgress=p;r.angle=2.77*r.airStyle;r.airYaw=.32*r.airStyle;r.airPitch=.28*r.airStyle;r.vy=5-10*p;
 pose(r,0,0,0);pose.root.updateMatrixWorld(true);
 const fin=pose.root.userData.pairs.map(p=>p.finGroup.getWorldPosition(new THREE.Vector3()));
 const finTip=pose.root.userData.pairs.map(p=>p.finGroup.localToWorld(new THREE.Vector3(0,0,.24)));
 const wrist=pose.root.userData.pairs.map(p=>pos('hand_'+(p.side===1?'l':'r')));
 const grip=pose.root.userData.pairs.map((p,j)=>wrist[j].distanceTo(p.grip));
 const pelvis=pos('pelvis'),chest=pos('spine_03');
 const thigh= ['l','r'].map(s=>pos('calf_'+s).sub(pos('thigh_'+s)).normalize());
 const metric={spread:fin[0].distanceTo(fin[1]),tipSpread:finTip[0].distanceTo(finTip[1]),vertical:Math.abs(finTip[0].y-finTip[1].y),hip:pelvis.y,chest:chest.y,wrist:wrist.map(a=>a.toArray().map(x=>+x.toFixed(3))),grip:Math.max(...grip),split:thigh[0].angleTo(thigh[1])*180/Math.PI};
 if(i===0)entry=metric;if(i===45){peak=metric;peak.fins=finTip.map(v=>v.toArray());peak.hips=[pos("thigh_l"),pos("thigh_r")].map(v=>v.toArray());peak.calves=[pos("calf_l"),pos("calf_r")].map(v=>v.toArray());}if(i===90)exit=metric;
 maxGrip=Math.max(maxGrip,...grip);
 const now=Object.keys(human.rest).map(pos);
 if(prev)for(let k=0;k<now.length;k++){const d=now[k].distanceTo(prev[k]);if(d>maxJump){maxJump=d;worst={i,name:Object.keys(human.rest)[k],d};}}
 prev=now;
}
console.log({entryHip:entry.hip,peakHip:peak.hip,exitHip:exit.hip,split:peak.split,vertical:peak.vertical,tipSpread:peak.tipSpread,maxGrip,maxJump,worst});
assert.ok(peak.hip-entry.hip>.18,'body lifts away from deck at apex');
assert.ok(peak.split>95&&peak.split<140,'strong anatomical scissor');
assert.ok(peak.vertical>.9&&peak.tipSpread>1.55,'one fin high, other low');
assert.ok(maxGrip<.02,'both wrists reach their actual rails');
assert.ok(maxJump<.075,'no discontinuous knee inversion in 90 Hz pose sample');
assert.ok(Math.abs(exit.hip-entry.hip)<.04&&exit.spread<.35,'recovers to smooth planing silhouette');
