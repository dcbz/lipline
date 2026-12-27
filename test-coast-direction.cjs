const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),THREE=require('./three.min');
const env={THREE,console,CFDWave:{worldX:x=>-3.8+x*2.2,worldZ:z=>21.8+z*2.2,scale:2.2}};
vm.createContext(env);vm.runInContext(fs.readFileSync('coast.js','utf8')+'\nthis.coast=coast;',env);
(async()=>{
 const scene=new THREE.Scene();await env.coast(scene,{cfd:true});
 const beach=scene.getObjectByName('Shoreward sandy beach (+x)'),wash=scene.getObjectByName('Shoreward swash (+x)');
 assert.ok(beach&&wash,'CFD must have sandy shore on +x');
 const a=beach.geometry.attributes.position;let min=Infinity,max=-Infinity;for(let i=0;i<a.count;i++){min=Math.min(min,a.getX(i));max=Math.max(max,a.getX(i));}
 assert.ok(min>14&&min<15&&max>50,'beach must start at shore, not downline');
 let rocks=0,parallel=0;const mtx=new THREE.Matrix4(),v=new THREE.Vector3();
 // The detailed hewn masonry batch is located along the measured cross-shore wall, not x=15.
 for(const m of scene.children){if(!m.isInstancedMesh||m.geometry.type!=="BoxGeometry"||m.geometry.attributes.position.count<100)continue;for(let i=0;i<m.count;i++){m.getMatrixAt(i,mtx);v.setFromMatrixPosition(mtx);if(v.z>-12&&v.z<-3&&v.x<15)rocks++;if(v.x>15&&v.x<19&&v.z<-20&&v.z>-190)parallel++;}}
 assert.ok(rocks>30,'physical cross-shore wall remains');assert.ok(parallel===0,'legacy shore-parallel wall still present');
 console.log({beachX:[min,max],crossWallBlocks:rocks,parallelWallBlocks:parallel});
})();
