const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),THREE=require('./three.min');
global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.4);
const wall={rawX0:-11,rawZ0:-6,slope:.85},env={THREE,console,CFDWave:C};
vm.createContext(env);vm.runInContext(fs.readFileSync('coast.js','utf8')+'\nthis.coast=coast;',env);
(async()=>{
 const scene=new THREE.Scene();await env.coast(scene,{cfd:true,wall});
 assert.ok(scene.getObjectByName('Shoreward sandy beach (+x)'));
 const startX=C.worldX(-11),startZ=C.worldZ(-6),slope=.85;
 let blocks=0,maxErr=0;const mtx=new THREE.Matrix4(),p=new THREE.Vector3(),scale=new THREE.Vector3(),q=new THREE.Quaternion(),local=new THREE.Vector3();
 for(const m of scene.children){if(!m.isInstancedMesh||m.geometry.type!=='BoxGeometry'||m.geometry.attributes.position.count<100)continue;
   for(let i=0;i<m.count;i++){m.getMatrixAt(i,mtx);mtx.decompose(p,q,scale);
     const angle=Math.atan2(-2*(q.x*q.z-q.w*q.y),1-2*(q.y*q.y+q.z*q.z));
     // Find the hewn blocks with their long axes deliberately angled.
     if(Math.abs(Math.abs(angle)-Math.atan(slope))>.08||scale.x<1||scale.x>3.6||scale.y<.6||scale.y>1||scale.z<1.9||scale.z>3.2)continue;
     const face=local.set(0,0,-.5).applyMatrix4(mtx),err=Math.abs(-face.z-(startZ+slope*(face.x-startX)));
     maxErr=Math.max(maxErr,err);blocks++;
   }
 }
 assert.ok(blocks>30&&maxErr<.25,'stone water-facing side must match the simulated reflecting line');
 const r=new C.RecordedOcean({frames:[{time:0}],wall});
 for(const x of [-9,-3,2]){const z=-6+slope*(x+11);assert.ok(r.hitsBreakwall(C.worldX(x),C.worldZ(z-.2)));assert.ok(!r.hitsBreakwall(C.worldX(x),C.worldZ(z+.3)));}
 console.log({blocks,maxErr});
})();
