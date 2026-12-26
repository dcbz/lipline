const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=process.argv[2]||__dirname,Surf=require(path.join(root,'ocean.js')),Line=require(path.join(root,'ride.js')),env={Surf};
vm.createContext(env);vm.runInContext(fs.readFileSync(path.join(root,'water.js'),'utf8')+'\nthis.section=makePlungingSection;',env);
let total=0,tipmean=0,n=0,periods=[];
for(const seed of [0,1,8,27,88]){
 const r=Line.startRide('wedge',0,seed);let run=0,max=0,open=0,tip=0,frames=0;
 for(let i=0;i<840;i++){
  Line.step(r,{steer:r.phase==='ride'&&r.rideTime<.8?-.43:0},1/90);
  if(r.phase!=='ride'||r.air||r.crash||i%6)continue;
  const s=env.section(r.sea,r.z,r.t),a=env.section(r.sea,r.z+3,r.t),point=s.point(.63,r.sea.height(s.cx+.63,r.z)),gap=point.y-r.sea.height(point.x,r.z);
  if(r.inTube){tip+=gap;frames++;tipmean+=gap;n++;}
  const good=r.inTube&&s.R-s.join>2.5&&gap>1.25&&a.R-a.join>2.0&&a.pocketRoof-a.pocketFloor>1.15;
  if(good){run+=6/90;open++;total++;}else run=0;
  max=Math.max(max,run);
 }
 periods.push({seed,max:+max.toFixed(2),frames:open,avgTip:+(tip/frames).toFixed(2)});
}
console.log({total,tipMean:tipmean/n,periods});
if(!process.argv[2]){
 assert.ok(total>=320&&tipmean/n>1.65&&periods.every(p=>p.max>3.5),
   'stable hollow and visible downline pocket across all five deterministic swells');
}
