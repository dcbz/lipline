const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf};vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/water.js','utf8')+'\nthis.water=buildWater;this.section=makePlungingSection;',env);
const scene=new THREE.Scene(),water=env.water(scene,true),r=Line.create('wedge');
let bursts=0,curtains=0,clear=0,maxDrop=0,airPocket=0,clouds=0,highCloud=0,fallingPackets=0,impactPackets=0;
for(let i=0;i<7*90;i++){
 Line.step(r,{},1/90);if(i%36)continue;
 const edges=water(r,r.t),jet=scene.children[0].children[0].geometry;
 const pos=jet.attributes.position,data=jet.attributes.jetData;
 for(let j=0;j<data.count;j+=14){
  if(data.getX(j)>.45){curtains++;maxDrop=Math.max(maxDrop,pos.getY(j)-pos.getY(j+13));}
  if(data.getX(j)<.02)clear++;
 }
 const cloud=scene.children[0].children[1].geometry,style=cloud.attributes.puff,center=cloud.attributes.center;
 for(let j=0;j<style.count;j++){if(style.getZ(j)>.25){clouds++;if(j%cloud.userData.cloudPerRow>=cloud.userData.impactPerRow)fallingPackets++;else impactPackets++;const x=center.getX(j),z=-center.getZ(j);highCloud=Math.max(highCloud,center.getY(j)-r.sea.height(x,z));}}
 bursts+=edges.filter(x=>x[4]>2&&x[3]>.25).length;
 for(let z=r.z-3;z<r.z+8;z+=.8){
  const s=env.section(r.sea,z,r.t);
  if(!s.curling)continue;
  const x=s.cx+(s.join+s.R)/2,base=r.sea.height(x,z);
  const candidate=new THREE.Vector3(x,base+.50,-z);
  if(water.dry(candidate)&&water.rayBlocked(candidate,candidate.clone().add(new THREE.Vector3(0,25,0))))airPocket++;
 }
}
console.log({bursts,curtains,clear,maxDrop,airPocket,clouds,highCloud,fallingPackets,impactPackets});
assert.ok(bursts>100&&curtains>30&&clear>100&&maxDrop>.8&&airPocket>5&&clouds>100&&highCloud>1.1&&fallingPackets>100&&impactPackets>100,'impact and open air pocket coexist');
