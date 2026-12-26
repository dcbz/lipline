const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min');
const env={THREE,Float32Array};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/gpu-spray.js','utf8')+'\nthis.build=buildGPUWaveSpray;',env);
for(const mobile of [true,false]){
 const scene=new THREE.Scene(),update=env.build(scene,mobile),r={},edges=[[1,2,-3,.9,.63],[7,.1,-7,.85,2.4]];
 const g=update.points.geometry,initial=g.attributes.position.array.slice(),d=update.history.image.data;
 const p=g.attributes.particle;assert.equal(p.count,mobile?24576:49152);
 assert.equal(update.history.image.width,512);assert.equal(update.history.image.height,32);
 update(r,.07,edges,1080);const first=d.slice();
 assert.ok(first.some(x=>Math.abs(x-.9)<1e-6)&&first.some(x=>Math.abs(x-.85)<1e-6));
 update(r,.08,[[5,3,-2,.75,.63],[8,0,-8,.74,2.4]],1080);
 assert.ok(d.some(x=>Math.abs(x-.9)<1e-6)&&d.some(x=>Math.abs(x-.75)<1e-6),'retains previous emitter and records moving crest');
 assert.deepEqual(g.attributes.position.array,initial,'no CPU particle position mutation');
 for(let i=0;i<40;i++)update(r,.05,[],1080);
 assert.ok(d.every(x=>x===0),'emitter history expires, no stale particles');
 update({},.05,edges,720);assert.equal(update.points.material.uniforms.pixels.value,720);
 assert.ok(update.points.material.vertexShader.includes('gravity*((age-flight)/drag)'));
 console.log({mobile,particles:p.count,emitterSlots:update.history.image.width/2,staticParticleBuffers:true});
}
