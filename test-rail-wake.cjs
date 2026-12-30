const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),THREE=require('./three.min.js');
const code=fs.readFileSync('cfd-water.js','utf8'),env={THREE,CFDWave:{velocity:(f,x,z)=>f,outside:()=>0}};
vm.createContext(env);vm.runInContext(code+';this.wake=makeRailWake;',env);
let t=0;const sea={frame:{ux:1.5,uz:2,uy:0},height:()=>.20,hitsBreakwall:()=>false};const r={sea,t:0,x:0,z:0,y:.2,vx:0,vz:9,railLoad:.65,speed:9,phase:'ride',crash:0,air:0};
const wake=env.wake({},THREE);
function tick(n=1){for(let i=0;i<n;i++){r.t+=1/60;r.x+=r.vx/60;r.z+=r.vz/60;wake.update(r);}}
wake.update(r);tick(60);assert.ok(wake.marks.length>20&&wake.marks.length<=240);const older=wake.marks[0];assert.ok(older.age>.2&&older.x>.3);assert.ok(wake.texture.image.data.some(x=>x>30));
const n=wake.marks.length;r.air=1;tick(15);assert.ok(wake.marks.length<=n);assert.ok(wake.marks.length>0);assert.ok(older.x>.3);
tick(120);assert.equal(wake.marks.length,0);assert.ok(wake.texture.image.data.every(x=>x===0));
r.air=0;r.z=0;r.t=0;wake.update(r);tick(30);assert.ok(wake.marks.length);
r.sea={...sea};r.t=0;wake.update(r);assert.equal(wake.marks.length,0);assert.ok(wake.texture.image.data.every(x=>x===0));
r.y=3;tick(60);assert.equal(wake.marks.length,0,'no emission off actual lower contact');
r.y=.2;r.crash=1;tick(60);assert.equal(wake.marks.length,0,'no rail wake from underwater tumble');
console.log('rail tracer: contact, physical flow, persistence after launch, decay, retry reset, airborne/underwater rejection pass');
