const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
for(const [file,code] of [['surfer.js','this.rig=buildSurfer'],['water.js','this.water=buildWater']])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8')+'\n'+code+';',env);
const scene=new THREE.Scene(),pose=env.rig(scene),r=Line.startRide('wedge',0,0),board=pose.root.userData.board,body=pose.root.userData.human;let samples=0,err=0,submerged=0,peak=0;
for(let i=0;i<900;i++){
 Line.step(r,{steer:r.phase==='ride'?-1:0},1/90);
 if(i%5)continue;
 pose(r,0,0,Math.atan2(r.vx,r.vz));pose.root.updateMatrixWorld(true);
 if(r.crash){
  const b=r.wipeBoard,world=board.getWorldPosition(new THREE.Vector3()),expected=new THREE.Vector3(b.x,b.y,-b.z);
  err=Math.max(err,world.distanceTo(expected));peak=Math.max(peak,world.distanceTo(pose.root.position));
  body.mesh.skeleton.update();assert.ok(body.mesh.skeleton.boneMatrices.every(Number.isFinite));
  submerged+=r.y<r.sea.height(r.x,r.z)-.5;samples++;
 }
 if(r.ended)break;
}
assert.ok(samples>35&&err<1e-5&&peak>2&&submerged>10,'visible independent board transform and submerged rider');
const retry=Line.startRide('wedge',1,1);pose(retry,0,0,0);assert.ok(board.position.distanceTo(new THREE.Vector3(0,0,.14))<1e-8&&board.quaternion.angleTo(new THREE.Quaternion())<1e-8,'new wave reattaches board');
const close=Line.startRide('wedge');
for(let i=0;i<1150;i++){Line.step(close,{},1/90);if(close.phase==='wash'&&close.phaseTime>.2)break;}
const terminal=(close.spot.length-2.1)*9.36,z=terminal+12;
for(let x=-13;x<=13;x++)assert.ok(close.sea.terminalFoam(x,z)>.9&&close.sea.terminalRoller(x,z)>.7,'broken water spans full playable shoulder');
const wscene=new THREE.Scene(),water=env.water(wscene,true);water(close,close.t);
const geo=wscene.children[0].geometry,p=geo.attributes.position,foam=geo.attributes.surf;let count=0,white=0;
for(let i=0;i<p.count;i++)if(Math.abs(p.getZ(i)+z)<1&&p.getX(i)>-13&&p.getX(i)<13){count++;white+=foam.getX(i)>.9;}
assert.ok(count>50&&white/count>.90,'actual terminal mesh contains opaque foamy roller');
console.log({samples,err,peak,submerged,white,count});
