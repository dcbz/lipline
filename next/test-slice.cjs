const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),THREE=require('../three.min'),Surf=require('../ocean'),Line=require('../ride');
const env={THREE,Surf,console,Uint8Array,Uint16Array,Float32Array,Int16Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(root+'/rider-human.js','utf8'),env);
vm.runInContext(fs.readFileSync(__dirname+'/surfer.js','utf8')+'\nthis.rig=buildSurfer;this.invert=authoredInvert;',env);
const pose=env.rig(new THREE.Scene()),h=pose.root.userData.human,v=h.vest,g=v.geometry;
assert.ok(v.isSkinnedMesh&&v.visible&&v.skeleton===h.mesh.skeleton);
assert.equal(v.skeleton.bones.length,50);
assert.ok(g.attributes.position.count>1000&&g.attributes.position.count<4000);
assert.ok(g.attributes.position.array.every(Number.isFinite)&&g.attributes.normal.array.every(Number.isFinite));
for(let i=0;i<g.attributes.skinWeight.count;i++){
 const w=g.attributes.skinWeight,j=g.attributes.skinIndex;
 assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<.006);
 assert.ok(Math.max(j.getX(i),j.getY(i),j.getZ(i),j.getW(i))<50);
}
assert.equal(env.invert(.5).extension,1);assert.equal(env.invert(.5).scissor,1);assert.ok(env.invert(.23).tuck>.5&&env.invert(.8).tuck>.5);
assert.equal(env.invert(0).extension,0);assert.equal(env.invert(1).extension,0);
const r=Line.create('wedge');
for(let i=0;i<=90;i++){
 const t=i/90;r.t+=1/90;r.air=.1+t;r.airTrick='invert';r.trickProgress=t;r.airStyle=Math.pow(Math.sin(Math.PI*t),.82);r.angle=2.77*r.airStyle;r.airYaw=.32*r.airStyle;r.airPitch=.28*r.airStyle;r.vy=5-10*t;pose(r,0,0,0);pose.root.updateMatrixWorld(true);v.skeleton.update();
 const q=new THREE.Vector3();
 for(let j=0;j<g.attributes.position.count;j+=71)assert.ok(v.boneTransform(j,q.fromBufferAttribute(g.attributes.position,j)).toArray().every(Number.isFinite));
 assert.ok(pose.anchors().every(q=>q.toArray().every(Number.isFinite)));
}
const shader=fs.readFileSync(__dirname+'/cfd-water.js','utf8');assert.ok(shader.includes('vec3 axis=vec3(.78,.90,1.42);')&&!shader.includes('vec3 axis=mix(vec3(.82,.84,1.22)'));
console.log('Garment',g.attributes.position.count,'vertices,',g.index.count/3,'triangles, intact shared rig and authored invert curve');
