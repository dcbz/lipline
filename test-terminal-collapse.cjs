const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Surf=require('./ocean'),Line=require('./ride');
const env={Surf};vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/water.js','utf8')+'\nthis.section=makePlungingSection;',env);
for(const seed of [0,1,8,27,88]){
 const o=Line.startRide('wedge',0,seed).sea,z=(o.spot.length-2.1)*9.36+12;
 assert.equal(o.terminalFoam(0,z),0,'before swell arrives, no stationary terminal foam');
 assert.equal(o.terminalRoller(0,z),0,'no pre-existing whitewater mound');
 let peaked=0,peakTime=0,foamTime=0,post=null,isolated=false;
 for(let i=1;i<48;i++){
  o.advance(.25);const s=env.section(o,z,o.time),near=o.terminalFoam(s.cx+2.4,z),shore=o.terminalFoam(12,z);
  if(near>.06&&shore<.05)isolated=true;
  if(near<.16&&s.R>peaked){peaked=s.R;peakTime=o.time;}
  if(!foamTime&&near>.75&&shore>.65){foamTime=o.time;post=s;}
 }
 console.log(seed,{peaked,peakTime,foamTime,isolated,collapsed:post?.R});
 assert.ok(peaked>1.8&&isolated&&foamTime>peakTime&&post.R<1.5,'same approaching lip first pitches then collapses into expanding opaque water');
}
