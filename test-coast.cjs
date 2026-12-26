const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min.js');
const env={THREE,Uint8Array};vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/coast.js','utf8')+'\nthis.coast=coast;',env);
const scene=new THREE.Scene();env.coast(scene);
const batch=scene.children.filter(o=>o.isInstancedMesh),stone=batch.filter(o=>o.material.map&&o.material.bumpMap);
assert.ok(stone.length===2&&stone.every(o=>o.count>60));
assert.ok(stone.every(o=>o.material.map.image.width===256&&o.material.bumpMap.image.height===256));
assert.ok(stone[0].material.map.image.data.some(v=>v<180));
for(const mesh of batch){assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));}
console.log('Textured sandstone blocks, weathered headland strata, finite instanced coast',batch.length,'batches');
