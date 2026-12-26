const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const THREE=require('./three.min.js'), Surf=require('./ocean.js'), Line=require('./ride.js');
const env={THREE,Surf,console};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/surfer.js','utf8')+'\nthis.rig=buildSurfer;',env);
vm.runInContext(fs.readFileSync(__dirname+'/water.js','utf8')+'\nthis.surface=buildWater;',env);
const scene=new THREE.Scene(),pose=env.rig(scene);
const rider=scene.children[0],r=Line.create('wedge');
const board=rider.userData.board;board.updateMatrixWorld(true);
const b=new THREE.Box3().setFromObject(board);
const dimensions=b.getSize(new THREE.Vector3());
assert.ok(dimensions.x>.49&&dimensions.x<.62&&dimensions.z>.93&&dimensions.z<1.13,'compact adult bodyboard proportions');
console.log('Board dimensions',dimensions.x.toFixed(2),dimensions.z.toFixed(2),'m');
pose(r,0,0,0);
const p=rider.userData.pairs[0],neutral=p.grip.clone();
for (let i=0;i<30;i++){r.t+=1/60;r.railLoad=.95;pose(r,0,.2,0);}
assert.ok(p.grip.distanceTo(neutral)>.15,'trailing hand should visibly release');
assert.ok(Math.abs(rider.userData.torso.position.x)>.045,'torso shifts independently of the board when carving');
for(const pair of rider.userData.pairs){
 assert.ok(Math.abs(pair.arm.lower.position.length()-.285)<1e-4,'fixed upper arm length');
 assert.ok(pair.arm.mesh.geometry.attributes.position.array.every(Number.isFinite));
 assert.ok(pair.arm.mesh.geometry.attributes.normal.array.every(Number.isFinite));
 assert.ok(pair.fingers[0].finger.rotation.x<.5||pair.side===1);
}
for(let i=0;i<60;i++){r.t+=1/60;r.railLoad=0;pose(r,0,0,0);}
assert.ok(p.grip.distanceTo(neutral)<.01,'returns to rail');
const footHeight=pair=>pair.finGroup.position.clone().applyMatrix4(pair.leg.lower.matrix).applyMatrix4(pair.leg.group.matrix).y;
rider.updateMatrixWorld(true);const footBefore=footHeight(p);
for(let i=0;i<30;i++){r.t+=1/60;r.legs=1;r.surfaceAngle=Math.PI/2;r.surfaceSpinning=true;pose(r,0,0,0);}
rider.updateMatrixWorld(true);
assert.ok(footHeight(p)>footBefore+.25,'fin actually lifts above the water');
assert.ok(Math.abs(rider.rotation.y-Math.PI/2)<.01,'whole board and body yaw with surface spin');
r.surfaceAngle=0;r.surfaceSpinning=false;r.legs=0;
for(let i=0;i<45;i++){r.t+=1/60;pose(r,0,0,0);}
rider.updateMatrixWorld(true);assert.ok(Math.abs(footHeight(p)-footBefore)<.02,'legs return to hydrodynamic trim');
const pairs=rider.userData.pairs;
const spread=()=>pairs[0].finGroup.getWorldPosition(new THREE.Vector3()).distanceTo(pairs[1].finGroup.getWorldPosition(new THREE.Vector3()));
const neutralSpread=spread();
r.air=.45;r.airTrick='invert';r.airStyle=1;r.angle=2.77;r.airYaw=.32;r.airPitch=.28;r.vy=.2;
for(let i=0;i<25;i++){r.t+=1/60;pose(r,0,0,0);}
rider.updateMatrixWorld(true);
const slickNormal=new THREE.Vector3(0,-1,0).applyQuaternion(rider.quaternion);
assert.ok(slickNormal.y>.8,'actual board slick points upwards in reference invert');
assert.ok(spread()>neutralSpread+.22,'fins visibly scissor apart');
console.log('Invert rig: slick normal',slickNormal.y.toFixed(2),'fin spread',spread().toFixed(2),'m');
r.air=r.angle=r.airYaw=r.airPitch=r.airStyle=r.vy=0;r.airTrick='';


for(const mobile of [true,false]){
 const scene=new THREE.Scene(),water=env.surface(scene,mobile);
 for(let f=0;f<3;f++){
  const edges=water(r,r.t);
  assert.equal(scene.children.length,1,'single continuous surface, no separate barrel');
  const geo=scene.children[0].geometry, pos=geo.attributes.position, surf=geo.attributes.surf;
  assert.ok(pos.array.every(Number.isFinite));assert.ok(geo.attributes.normal.array.every(Number.isFinite));
  assert.ok(surf.array.every(Number.isFinite));assert.ok(edges.length>0,'crest spray exists');
  let white=0,fold=0;for(let i=0;i<pos.count;i++){if(surf.getX(i)>.63)white++;if(i% (mobile?137:193)&&pos.getX(i)<pos.getX(i-1)-.005)fold++;}
  assert.ok(white>100,'meaningful whitewater area');assert.ok(fold>0,'surface genuinely folds at crest');
  for(let k=0;k<30;k++)Line.step(r,{},1/90);
  console.log(mobile?'mobile':'desktop', 'white vertices',white,'folds',fold,'spray emitters',edges.length);
 }
}
console.log('Articulated hand release and regrip, constant arm length, continuous folded water, foam and spray OK');
