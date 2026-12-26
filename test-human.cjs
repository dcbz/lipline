const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
vm.runInContext(fs.readFileSync(__dirname+'/surfer.js','utf8')+'\nthis.rig=buildSurfer;',env);
const scene=new THREE.Scene(),pose=env.rig(scene),r=Line.create('wedge'),human=pose.root.userData.human;
assert.ok(human.mesh.isSkinnedMesh && human.mesh.skeleton.bones.length===50);
const geo=human.mesh.geometry,p=geo.attributes.position,w=geo.attributes.skinWeight;
assert.ok(p.count>13000&&geo.index.count/3>26000);
for(let i=0;i<w.count;i++)assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<.006,'skin weights normalized');
let count=0;
for(let i=0;i<340;i++){
 const steer=i>=30&&i<62?.68:i>=62&&i<165&&!r.air?-1:0,lip=i===110||(r.air>.15&&!r.roll);
 Line.step(r,{steer,lip},1/90);if(r.crash)break;if(i%18)continue;
 const a=r.sea.sample(r.x,r.z),yaw=Math.atan2(r.vx,r.vz);
 pose(r,r.air?Math.atan2(r.vy,r.speed):Math.atan(a.sz)*.6,r.air?0:-Math.atan(a.sx)*.55+r.railLoad*.5,yaw);
 human.mesh.skeleton.update();assert.ok(human.mesh.skeleton.boneMatrices.every(Number.isFinite));
 const pt=new THREE.Vector3(),box=new THREE.Box3();
 for(let j=0;j<p.count;j+=13){human.mesh.boneTransform(j,pt.fromBufferAttribute(p,j));assert.ok(pt.toArray().every(Number.isFinite));box.expandByPoint(pt);}
 assert.ok(box.getSize(new THREE.Vector3()).length()<2.8,'skinned body retains sane dimensions');count++;
}
assert.ok(count>12);console.log('Real anatomical skinned mesh',p.count,'vertices,',human.mesh.skeleton.bones.length,'bones,',count,'ride poses checked');

// Both trim and tube poses support the upper body; pelvis stays on deck.
// These are board-coordinate heights, independent of wave bank or pitch.
const neutral=Line.create('wedge');neutral.railLoad=0;neutral.inTube=false;pose(neutral,0,0,0);
let pelvis=human.rest.pelvis.bone.position.y,chest=human.rest.spine_03.bone.position.y,head=human.rest.head.bone.position.y;
assert.ok(chest-pelvis>.13&&head-pelvis>.24,'arched trim with lifted head');
const tube=Line.create('wedge');tube.railLoad=0;tube.inTube=true;pose(tube,0,0,0);
pelvis=human.rest.pelvis.bone.position.y;chest=human.rest.spine_03.bone.position.y;head=human.rest.head.bone.position.y;
console.log('Tube hips/chest/head heights',pelvis.toFixed(2),chest.toFixed(2),head.toFixed(2));
assert.ok(chest-pelvis>.115&&head-pelvis>.18,'tube pose still arched');
