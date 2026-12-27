const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min');
global.Surf=require('./ocean');const CFDWave=require('./cfd-wave');CFDWave.configureScale(2.4);
const LOCKED={
 beach:'81ea5bc593ffc2c4296240ca83311b534ac05f2ec7c6bb747d2873a274f6f306',
 wash:'c694070526c6ce7df135756c6932745df440a56676762800f498d7814626e789',
 wall:'4385a225856309a0b9c3c2fb91c6ff558a5ff7a8aa4449768862d869c3977fa8'
};
const digest=(...arrays)=>{const h=crypto.createHash('sha256');for(const a of arrays)h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));return h.digest('hex')};
const ctx={THREE,CFDWave,console};vm.createContext(ctx);vm.runInContext(fs.readFileSync('coast.js','utf8')+'\nthis.coast=coast;',ctx);
(async()=>{
 const scene=new THREE.Scene();await ctx.coast(scene,{cfd:true,wall:{rawX0:-11,rawZ0:-6,slope:.85}});
 const beach=scene.getObjectByName('Shoreward sandy beach (+x)'),wash=scene.getObjectByName('Shoreward swash (+x)');
 const seawall=scene.children.find(o=>o.isInstancedMesh&&o.geometry.type==='BoxGeometry'&&o.geometry.attributes.position.count>100);
 const signature={beach:digest(beach.geometry.attributes.position.array,beach.geometry.index.array),wash:digest(wash.geometry.attributes.position.array,wash.geometry.index.array),
 wall:digest(seawall.geometry.attributes.position.array,seawall.instanceMatrix.array)};
 console.log(signature);
 const triangles=scene.children.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3*(m.count??1),0),batches=scene.children.filter(m=>m.isInstancedMesh).length;
 console.log({triangles,batches});
 assert.ok(batches<=8&&triangles<500000,'coast triangle and draw budget');
 // These digests are from the approved CFD61 game, before the coastal
 // art revision. No movement of the reflecting wall or water's edge.
 assert.deepEqual(signature,LOCKED);
 const cap=scene.getObjectByName('Continuous sandstone headland').material[2];
 assert.ok(cap.map.isDataTexture&&cap.bumpMap.isDataTexture&&cap.map!==seawall.material.map);
})().catch(e=>{console.error(e);process.exitCode=1});
