const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min');
global.Surf=require('./ocean');const CFDWave=require('./cfd-wave');CFDWave.configureScale(2.4);
const nap=ms=>new Promise(r=>setTimeout(r,ms));
function make({stall=false,fail=false}={}){
 const requests=[];let release;
 const makeTexture=url=>{const t=new THREE.Texture();t.name=url;return t};
 const FakeTHREE={...THREE,TextureLoader:class{loadAsync(url){
  requests.push(url);
  if(url.endsWith('cliff_normal.webp')){
    if(fail)return Promise.reject(Error('image missing'));
    if(stall)return new Promise(r=>{release=()=>r(makeTexture(url))});
  }
  return Promise.resolve(makeTexture(url));
 }}};
 const ctx={THREE:FakeTHREE,CFDWave,document:{},console:{warn(){}},setTimeout,clearTimeout};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync('coast.js','utf8')+'\nthis.coast=coast;',ctx);
 const scene=new THREE.Scene();let ready=false;
 const done=ctx.coast(scene,{cfd:true,wall:{rawX0:-11,rawZ0:-6,slope:.85}}).then(()=>ready=true);
 const cliff=scene.getObjectByName('Continuous sandstone headland').material[1];
 return {done,requests,cliff,ready:()=>ready,release:()=>release()};
}
(async()=>{
 const stalled=make({stall:true});assert.equal(stalled.requests.length,9);
 await nap(30);assert.equal(stalled.ready(),false);assert.equal(stalled.cliff.normalMap,null);
 await Promise.race([stalled.done,nap(800).then(()=>{if(!stalled.ready())throw Error('optional texture blocked the wave')})]);
 assert.ok(stalled.ready());assert.ok(stalled.cliff.map.isDataTexture);assert.equal(stalled.cliff.normalMap,null);assert.equal(stalled.cliff.roughnessMap,null);
 stalled.release();await nap(0);
 assert.match(stalled.cliff.map.name,/cliff_albedo/);assert.match(stalled.cliff.normalMap.name,/cliff_normal/);assert.match(stalled.cliff.roughnessMap.name,/cliff_roughness/);
 const warm=make();await warm.done;assert.match(warm.cliff.normalMap.name,/cliff_normal/);
 const failed=make({fail:true});await failed.done;assert.ok(failed.cliff.map.isDataTexture);assert.equal(failed.cliff.normalMap,null);
 console.log('Optional scenery deadline, atomic late upgrade, normal cached materials and failed texture fallback passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
