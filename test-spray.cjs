const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const THREE=require('./three.min.js'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/break.js','utf8').replace('return { create };','return { create, makeSpray };')+'\nthis.BreakView=BreakView;',env);
vm.runInContext(fs.readFileSync(__dirname+'/water.js','utf8')+'\nthis.water=buildWater;',env);
for(const mobile of [true,false]){
 const scene=new THREE.Scene(), updateWater=env.water(scene,mobile),updateSpray=env.BreakView.makeSpray(scene,mobile);
 const points=scene.children[1],g=points.geometry,drop=g.attributes.drop,velocity=g.attributes.velocity,pos=g.attributes.position;
 const r=Line.create('wedge',0,42);let live=0,maxSize=0,launch=0;
 for(let i=0;i<120;i++){
  Line.step(r,{},1/60);
  const edges=i%4===0?updateWater(r,r.t):[];
  updateSpray(r,1/60,edges,1080);
  for(let j=0;j<drop.count;j++)if(drop.getX(j)>0){
    live++;maxSize=Math.max(maxSize,drop.getY(j));launch=Math.max(launch,velocity.getY(j));
    assert.ok(Number.isFinite(pos.getX(j)+pos.getY(j)+pos.getZ(j)), 'finite spray coordinates');
  }
 }
 assert.ok(live>5000&&launch>2&&maxSize<.065,'fine, moving droplets rather than large particle blobs');
 const next=Line.create('wedge',1,34);next.crash=true;
 updateSpray(next,1/60,[],1080);
 assert.ok(Array.from(drop.array).filter((_,i)=>i%2===0&&drop.array[i]>0).length<100,'old ride spray is cleared');
 console.log({mobile,live,maxSize,launch});
}
