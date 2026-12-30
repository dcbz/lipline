const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),THREE=require('./three.min');
const env={THREE};vm.createContext(env);
vm.runInContext(fs.readFileSync(__dirname+'/lighting.js','utf8')+'\nthis.build=buildDaylight;',env);
for(const [mobile,hdr] of [[false,true],[true,true],[true,false]]){
 const passes=[],renderer={capabilities:{isWebGL2:hdr},getContext:()=>({getExtension:n=>hdr&&n==='EXT_color_buffer_float'}),getDrawingBufferSize:v=>v.set(1200,800),setRenderTarget:t=>{renderer.target=t},render:(s,c)=>passes.push({target:renderer.target,shader:s.children[0].material.fragmentShader})};
 const light=env.build(renderer,mobile);assert.equal(light.hdr,hdr);
 light.resize();light.begin();const world=renderer.target;
 assert.equal(world.width,1200);assert.equal(world.height,800);
 assert.equal(world.texture.type,hdr?THREE.HalfFloatType:THREE.UnsignedByteType);
 assert.equal(!!world.depthTexture,hdr);
 const camera=new THREE.PerspectiveCamera(59,1.5,.035,600);camera.position.set(0,1,2);camera.lookAt(1,1,-12);light.finish(camera);
 assert.equal(passes.length,5);
 assert.equal(passes[0].target.width,mobile?300:400);
 assert.equal(passes[3].target.width,300);assert.equal(passes[4].target,null);
 assert.ok(passes[3].shader.includes('texture2D(depthMap')&&passes[4].shader.includes('srgb'));
 console.log({mobile,hdr,depth:light.depth,scene:[world.width,world.height],bloom:passes[0].target.width,passes:passes.length});
}

// Motion blur must be actual camera reprojection and must reset on
// start, resized surfaces, large camera movement, wipeout, and no depth.
for(const hdr of [true,false]){
 const passes=[],renderer={capabilities:{isWebGL2:hdr},getContext:()=>({getExtension:n=>hdr&&n==='EXT_color_buffer_float'}),getDrawingBufferSize:v=>v.set(390,844),setRenderTarget:t=>{renderer.target=t},render:s=>passes.push(s.children[0].material)};
 const light=env.build(renderer,true),cam=new THREE.PerspectiveCamera(62,390/844,.035,600);
 cam.position.set(0,1,2);cam.lookAt(0,1,-8);light.resize();
 const step=frame=>{light.finish(cam,frame);return passes.at(-1).uniforms;};
 assert.equal(step({dt:1/60,speed:11}).motionGain.value,0);
 cam.position.z-=.1;cam.lookAt(0,1,-8);
 const active=step({dt:1/60,speed:11});
 assert.equal(active.motionGain.value,hdr?1:0);
 assert.ok(active.maxBlurPx.value<=4);
 assert.ok(active.inverseVP.value.elements.every(Number.isFinite));
 assert.equal(step({dt:1/60,speed:11,reset:true}).motionGain.value,0);
 assert.equal(step({dt:1/60,speed:11}).motionGain.value,0);
 cam.position.z-=6;assert.equal(step({dt:1/60,speed:11}).motionGain.value,0);
 light.resize();assert.equal(step({dt:1/60,speed:11}).motionGain.value,0);
}
console.log('Depth-aware bounded motion blur resets and depth fallback passed');

// Memory-constrained mobile startup should not allocate floating-point
// render targets or compile the expensive full-screen motion shader.
for(const safe of [false,true]){
 const passes=[],renderer={capabilities:{isWebGL2:true},getContext:()=>({getExtension:()=>true}),getDrawingBufferSize:v=>v.set(480,854),setRenderTarget:t=>{renderer.target=t},render:s=>passes.push(s.children[0].material)};
 const l=env.build(renderer,true,true,safe);l.resize();l.begin();
 assert.equal(l.hdr,false);assert.equal(renderer.target.texture.type,THREE.UnsignedByteType);
 assert.equal(!!renderer.target.depthTexture,!safe);
 const cam=new THREE.PerspectiveCamera(62,480/854,.035,600);
 l.finish(cam,{dt:1/60,speed:12});assert.equal(passes.length,safe?1:5);
 const composite=passes.at(-1);assert.ok(!composite.fragmentShader.includes('oldClip=previousVP'));
 l.finish(cam,{dt:1/60,speed:12});assert.equal(composite.uniforms.motionGain.value,0);
}
console.log('Lean mobile and one-pass safe recovery profiles passed');
