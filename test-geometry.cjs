const fs=require('fs'),vm=require('vm'),THREE=require('./three.min.js'); 
const sandbox={THREE,console,window:{addEventListener(){}},localStorage:{getItem(){return '0'}},Math,Float32Array,Uint16Array,Uint8Array,performance};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('game.js','utf8'),sandbox);
const result=vm.runInContext(`
scene=new THREE.Scene();
buildRiderMesh();
for(const mode of ['paddle','ride','tube','air','wipeout']){
 rider.mode=mode;rider.engaged=mode!=='paddle';rider.x=12;rider.z=500;rider.y=2;input.up=1;updateRiderMesh(0.016);
 riderGrp.updateMatrixWorld(true);
 let n=0;let bad=0;riderGrp.traverse(m=>{if(m.isMesh){n++;for(const x of m.geometry.attributes.position.array)if(!Number.isFinite(x))bad++;for(const x of m.matrixWorld.elements)if(!Number.isFinite(x))bad++;}});
 if(bad)throw new Error(mode+' invalid coordinates');
}
buildCoastline();
({riderObjects:riderGrp.children.length,sceneObjects:scene.children.length,riderBounds:new THREE.Box3().setFromObject(riderGrp).getSize(new THREE.Vector3()).toArray()})`,sandbox);
console.log(result);
