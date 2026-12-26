const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min'),Surf=require('./ocean'),Line=require('./ride');
const env={THREE,Surf,Float32Array,Uint8Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/water.js','utf8')+'\nthis.make=buildWater;',env);
const r=Line.create('wedge',0,27),scene=new THREE.Scene(),water=env.make(scene,true);
water(r,r.t);const mat=scene.children[0].material,map=mat.uniforms.flowMap.value,data=map.image.data,initial=data.slice();
let pos=0,neg=0,side=0,changed=0,maxErr=0;
for(let f=0;f<360;f++)Line.step(r,{},1/90);
water(r,r.t);const sea=r.sea;
for(let j=0;j<map.image.height;j++)for(let i=0;i<map.image.width;i++){
 const k=Math.min(Surf.M-1,j*2)*Surf.N+Math.min(Surf.N-1,i*2),q=4*(j*map.image.width+i),depth=Math.max(.3,sea.depth[k]);
 const u=(sea.main.u[k]+sea.side.u[k])/depth, v=(sea.main.v[k]+sea.side.v[k])/depth;
 const ur=(data[q]/255-.5)*12,vr=(data[q+1]/255-.5)*12;
 maxErr=Math.max(maxErr,Math.abs(ur-Math.max(-6,Math.min(6,u))),Math.abs(vr-Math.max(-6,Math.min(6,v))));
 if(ur>.2)pos++;if(ur<-.2)neg++;if(data[q+2]>12)side++;if(data[q]!==initial[q]||data[q+1]!==initial[q+1])changed++;
}
assert.ok(pos>100&&neg>100&&side>100&&changed>200&&maxErr<.025,'map represents actual signed shoreward, reflected and downline current');
assert.ok(mat.fragmentShader.includes('phase2')&&mat.fragmentShader.includes('texture2D(flowMap'));
console.log({width:map.image.width,height:map.image.height,pos,neg,side,changed,maxErr});
