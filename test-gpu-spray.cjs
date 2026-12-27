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
// The tracked wedge trough is below the reference y=0 sea level.
// Keep the fixed particle budget focused on real nearby impact sources,
// while retaining a portion of distant sources and their exact births.
{
 const update=env.build(new THREE.Scene(),true),r={x:-4,z:70,sea:{data:{swell:'aframe'}}};
 const edges=[];
 for(let i=0;i<12;i++)edges.push([-4+i*.4,-3,-70+i*.2,.8,2.7]);
 for(let i=0;i<200;i++)edges.push([35+i*.08,1,80+i*.2,.85,2.7]);
 update(r,.07,edges,844);
 const d=update.history.image.data,width=update.history.image.width,slots=width/2;
 let local=0,far=0;
 for(let i=112;i<slots;i++){const k=(width+i)*4;if(d[k+3]>.1){if(d[k+1]<-2)local++;else far++;}}
 assert.ok(local>=110&&far>0,'nearby real impact emitters receive most fixed GPU slots');
 assert.ok(update.points.material.vertexShader.includes('em.y-mix(3.5,1.1,impact)'),'do not globally erase spray born below sea level');
 console.log({localImpactSlots:local,distantImpactSlots:far});
}
// Wall reflection and already-resolved droplet births use a small
// secondary sub-budget, never the high-energy lip-impact slots.
{
 const update=env.build(new THREE.Scene(),true),r={x:-4,z:70,sea:{data:{swell:'aframe'}}};
 const edges=[[-4,0,-70,.8,.8],[-4,0,-70,.8,1.4,1,.2,-2],[-4,1,-70,.8,1.7,.1,.2,-.5],[-4,0,-70,.8,2.7]];
 update(r,.07,edges,844);
 const d=update.history.image.data,width=update.history.image.width,slots=width/2,row=width*4;let wall=0,resolved=0,impact=0;
 for(let i=0;i<slots;i++){const q=d[row+(slots+i)*4];if(i>=112)assert.ok(q>2||q===0,'only real lip impacts in main impact slots');if(Math.abs(q-1.4)<1e-5)wall++;if(Math.abs(q-1.7)<1e-5)resolved++;if(q>2)impact++;}
 assert.ok(wall>0&&resolved>0&&impact>0&&wall+resolved<=24);console.log({wallSlots:wall,resolvedSlots:resolved,lipSlots:impact});
}
