const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/rider-human.js','utf8'),env);
vm.runInContext(fs.readFileSync(__dirname+'/surfer.js','utf8')+'\nthis.rig=buildSurfer;',env);
const pose=env.rig(new THREE.Scene()),human=pose.root.userData.human,board=pose.root.userData.board;
assert.ok(human.hair.visible&&human.hair.parent===human.rest.head.bone);
assert.ok(human.hair.geometry.attributes.position.count>1000);
assert.ok(human.hair.geometry.attributes.position.array.every(Number.isFinite));
const materials=new Map();
pose.root.traverse(o=>{
  if(o.isMesh&&o.visible)for(const m of [].concat(o.material)){
    const key=m.customProgramCacheKey();
    if(key.startsWith('lipline-wet-surface-4:'))materials.set(key.split(':')[1],m);
  }
});
assert.deepEqual([...materials.keys()].sort(),['deck','fin','human','rail','rubber','slick']);
for(const [key,mat] of materials){
  let shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
  mat.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('vRiderRest=position;'),key+' uses bind/object-space coordinates');
  assert.ok(shader.fragmentShader.includes('normal=grBump(-vViewPosition,normal,gearHeight);'),key+' uses micro-normal detail');
  assert.ok(shader.fragmentShader.includes('roughnessFactor=clamp(gearRough'),key+' uses per-fragment roughness');
}
const [outline,deck,slick]=board.children;
deck.geometry.computeBoundingBox();slick.geometry.computeBoundingBox();
assert.ok(slick.geometry.boundingBox.min.y+slick.position.y < deck.geometry.boundingBox.min.y+deck.position.y-.008,'bottom material must protrude from deck cap');
const original=human.mesh.geometry.attributes.position.array.slice(),originalColor=human.mesh.geometry.attributes.color.array.slice();
for(const load of [-1,0,1]){
  const r=Line.create('wedge');r.railLoad=load;r.phase='ride';pose(r,0,0,0);
  assert.ok(human.mesh.geometry.attributes.position.array.every((v,i)=>v===original[i]));
  assert.ok(human.mesh.geometry.attributes.color.array.every((v,i)=>v===originalColor[i]));
}
console.log('Six distinct stable PBR surfaces,',human.hair.geometry.attributes.position.count,'hair vertices, orange slick below deck, rest coordinates unchanged across pose.');
