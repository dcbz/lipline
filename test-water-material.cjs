const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
for(const [f,x] of [['rider-human.js',''],['water.js','this.water=buildWater;'],['surfer.js','this.rig=buildSurfer;']])
 vm.runInContext(fs.readFileSync(__dirname+'/'+f,'utf8')+'\n'+x,env);
let checked=0,contactSamples=0,maxContactDelta=0;
for(const seed of [0,1,27,88]){
 const r=Line.create('wedge',0,seed),scene=new THREE.Scene(),water=env.water(scene,true),pose=env.rig(scene),grid=scene.children[0].geometry;
 for(let i=0;i<7*90;i++){
  Line.step(r,{},1/90);if(i%90)continue;
  water(r,r.t);
  const p=grid.attributes.position,uv=grid.attributes.flowUV,nx=137;
  for(let row=0;row<p.count;row+=nx)for(let x=1;x<nx;x++){
   const a=row+x-1,b=a+1,d=Math.hypot(p.getX(b)-p.getX(a),p.getY(b)-p.getY(a));
   // UV measures the actual bent profile, not its folded x projection.
   assert.ok(uv.getX(b)>=uv.getX(a)-.00003);
   assert.ok(Math.abs(uv.getX(b)-uv.getX(a)-d)<.0001,'no distorted or nonfinite material coordinate');
   // Beyond the returning lip, rendering should use the solved planing
   // surface beneath the board. The visual roller must not cover the rider.
   if(x/(nx-1)>.24+.62*.8&&Math.abs(p.getX(b)-r.x)<.40&&Math.abs(-p.getZ(b)-r.z+.40)<.52){
     const delta=Math.abs(p.getY(b)-r.sea.height(p.getX(b),-p.getZ(b)));
     maxContactDelta=Math.max(maxContactDelta,delta);contactSamples++;
   }
  }
  checked++;
 }
 const neutral=Line.create('wedge',0,seed);neutral.railLoad=0;pose(neutral,0,0,0);
 const h=pose.root.userData.human;
 for(const side of ['l','r']){
  const w=h.rest['hand_'+side],forward=h.rest['middle_01_'+side].head.clone().sub(w.head).normalize(),width=h.rest['index_01_'+side].head.clone().sub(h.rest['pinky_01_'+side].head).normalize();
  const palm=forward.cross(width).normalize().multiplyScalar(side==='l'?1:-1).applyQuaternion(w.bone.quaternion);
  assert.ok(palm.dot(new THREE.Vector3(0,-1,0))>.61,'palm faces down to deck under neutral grip');
  assert.ok(w.bone.position.y>.01&&w.bone.position.y<.16,'wrist remains on board');
 }
}
assert.ok(contactSamples>20&&maxContactDelta<.16,'rendered contact floor stays near physical board support');
console.log({contactSamples,maxContactDelta});
console.log('Metric flow coordinates and board-facing palms checked across',checked,'meshed seeded wave frames');
