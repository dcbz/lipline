const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('./three.min.js'),Surf=require('./ocean');
function build(fail=false){
  const pending=[];
  const Fake={...THREE,TextureLoader:class{
    load(url,resolve,_,reject){pending.push(()=>fail?reject(Error('offline')):resolve(new THREE.Texture()));}
    loadAsync(url){return new Promise((resolve,reject)=>pending.push(()=>fail?reject(Error('offline')):resolve(new THREE.Texture())));}
  }};
  const ctx={THREE:Fake,Surf,console,document:{},Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('rider-human.js','utf8'),ctx);
  vm.runInContext(fs.readFileSync('surfer.js','utf8')+'\nthis.rig=buildSurfer;',ctx);
  const human=ctx.rig(new THREE.Scene()).root.userData.human;
  assert.equal(pending.length,3);
  assert.ok(human.hair.visible&&!human.hairDetail.visible,'fallback remains usable while textured art loads');
  assert.equal(human.hairDetail.parent,human.rest.head.bone);
  const g=human.mesh.geometry,uv=g.attributes.uv,norm=g.attributes.normal;
  assert.equal(g.attributes.position.count,14677);
  assert.equal(g.index.count/3,27036);assert.equal(uv.count,norm.count);
  for(let i=0;i<uv.count;i++){
    assert.ok(Number.isFinite(uv.getX(i))&&Number.isFinite(uv.getY(i)));
    assert.ok(Math.abs(Math.hypot(norm.getX(i),norm.getY(i),norm.getZ(i))-1)<.001);
  }
  // Face regions must use anatomical labels rather than chroma proxies.
  const labels=g.attributes.faceMaterial,pos=g.attributes.position;
  assert.equal(labels.count,pos.count);
  let frontSkin=0,eyeCount=0,scalpCount=0;
  for(let i=0;i<pos.count;i++){
    const head=labels.getX(i),scalp=labels.getY(i),eye=labels.getZ(i);
    assert.ok([head,scalp,eye].every(v=>v===0||v===1));
    if(scalp){assert.equal(head,1);assert.equal(eye,0);scalpCount++;}
    if(eye){assert.equal(head,1);assert.equal(scalp,0);eyeCount++;}
    // Central forehead, cheeks, nose and jaw are neither clothing nor scalp.
    if(head&&!eye&&pos.getY(i)<.11&&Math.abs(pos.getX(i))<.065&&pos.getZ(i)>.49&&pos.getZ(i)<.615){
      assert.equal(scalp,0,'face vertex must not inherit scalp pigment');frontSkin++;
    }
  }
  assert.ok(frontSkin>500&&eyeCount>100&&scalpCount>100);
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
  human.mesh.material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('vFaceMaterial=faceMaterial;'));
  assert.ok(shader.fragmentShader.includes('float hairMask=smoothstep(.35,.68,vFaceMaterial.g)'));
  assert.ok(shader.fragmentShader.includes('float eyeMask=smoothstep(.3,.75,vFaceMaterial.b)'));
  assert.ok(human.hairDetail.geometry.attributes.uv.count>2000);
  const mat=human.mesh.material;
  assert.equal(mat.userData.skinReady.value,0);
  return {human,mat,pending};
}
(async()=>{
 const good=build();good.pending.forEach(f=>f());await new Promise(r=>setImmediate(r));
 assert.equal(good.mat.userData.skinReady.value,1);
 assert.ok(!good.human.hair.visible&&good.human.hairDetail.visible);
 assert.ok(good.human.hairDetail.material.map&&good.human.hairDetail.material.normalMap);
 const bad=build(true);bad.pending.forEach(f=>f());await new Promise(r=>setImmediate(r));
 assert.equal(bad.mat.userData.skinReady.value,0);assert.ok(bad.human.hair.visible&&!bad.human.hairDetail.visible);
 console.log('Seam-correct skin UV/normal, fitted head groom, three async optional maps and fully usable offline fallback passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
