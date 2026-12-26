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
