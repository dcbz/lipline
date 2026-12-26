const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};
vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
for(const [file,code] of [['water.js','this.water=buildWater;this.section=makePlungingSection'],['surfer.js','this.rig=buildSurfer'],['break.js','this.chase=chooseChase']])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8')+'\n'+code,env);
let frames=0,dry=0,coreClear=0,inside=0,faceVisible=0,openingVisible=0,rounded=0;
for(const seed of [0,1,27]){
 const r=Line.startRide('wedge',0,seed),scene=new THREE.Scene(),w=env.water(scene,true),rig=env.rig(scene);let prev=null;
 for(let i=0;i<600;i++){
  Line.step(r,{steer:r.phase==='ride'&&r.rideTime<.8?-.43:0},1/90);
  if(r.ended||r.crash)break;
  if(i%18||!r.inTube)continue;
  const yaw=Math.atan2(r.vx,r.vz),a=r.sea.sample(r.x,r.z);
  rig(r,Math.atan(a.sz*Math.cos(yaw)+a.sx*Math.sin(yaw))*.69,-Math.atan(a.sx)*.55+r.railLoad*.53,yaw);w(r,r.t);
  const c=env.chase(r,16/9,yaw,.2,w,prev,rig.anchors());prev=c;
  const p=w.pocketAt(-c.position.z);if(p.alpha<.75||p.width<2.2)continue;
  frames++;dry+=c.dry;coreClear+=c.coreOccluded===0;
  inside+=Math.abs(c.position.x-p.x)<p.width*.50&&c.position.y>r.sea.height(c.position.x,-c.position.z)&&c.position.y<p.roof;
  const camera=new THREE.PerspectiveCamera(c.fov,16/9,.035,600);camera.position.copy(c.position);camera.lookAt(c.target);camera.updateMatrixWorld(true);
  const visible=q=>{const v=q.clone().project(camera);return Math.abs(v.x)<.98&&Math.abs(v.y)<.98&&v.z<1&&v.z>0&&!w.rayBlocked(c.position,q,null,.30)};
  const z=r.z+2.5,s=env.section(r.sea,z,r.t);
  // Sample the inner face, not merely the roof, and a clear point down the pocket.
  let count=0;
  for(const f of [.56,.68,.78,.88]){
   const q=.63+(s.join-.63)*f,a=s.point(q,r.sea.height(s.cx+q,z));
   if(visible(new THREE.Vector3(a.x,a.y,-z)))count++;
  }
  faceVisible+=count>=2;
  const z2=r.z+4,p2=w.pocketAt(z2),y2=p2.floor+(p2.roof-p2.floor)*.35;
  openingVisible+=p2.width>1.4&&visible(new THREE.Vector3(p2.x+.35,y2,-z2));
  const own=env.section(r.sea,-c.position.z,r.t);
  // On a C profile the returning wall actually bends back behind the
  // physical-floor junction, rather than making a monotone triangular wedge.
  let minX=Infinity;
  for(let j=0;j<=40;j++){const q=.63+(own.join-.63)*j/40;minX=Math.min(minX,own.point(q,r.sea.height(own.cx+q,-c.position.z)).x)}
  rounded+=minX<own.cx+own.join-.16;
 }
}
console.log({frames,dry,coreClear,inside,faceVisible,openingVisible,rounded});
assert.ok(frames>=12&&dry===frames&&coreClear/frames>.7&&inside/frames>.50&&faceVisible/frames>.50&&openingVisible/frames>.50&&rounded/frames>.55,'rounded inner wall, dry camera and visible face and pocket');
