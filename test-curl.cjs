const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Surf=require('./ocean'),env={Surf};vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/water.js','utf8')+'\nthis.section=makePlungingSection;',env);
function intersects(a,b,c,d){
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 return cross(a,b,c)*cross(a,b,d)<-1e-9&&cross(c,d,a)*cross(c,d,b)<-1e-9;
}
let sections=0,folds=0,largest=0,lower=0;
for(const key of ['wedge','right','slab']){
 const sea=new Surf.Ocean(key);
 for(let t=0;t<sea.spot.length;t+=.8){
  sea.advance(Math.max(0,t-sea.time));
  for(let z=t*9.36-10;z<t*9.36+20;z+=1.8){
   const s=env.section(sea,z,t),p=[];
   for(let q=-3;q<=8;q+=.075){const y=sea.height(s.cx+q,z);const v=s.point(q,y);p.push(v);
    if(q>=s.join+.001){assert.ok(Math.abs(v.x-(s.cx+q))<1e-6&&Math.abs(v.y-y)<1e-6,'rideable floor is same physical surface');lower++;}
   }
   for(let i=0;i<p.length-1;i++)for(let j=i+2;j<p.length-1;j++)assert.ok(!intersects(p[i],p[i+1],p[j],p[j+1]),'no self-crossing curl');
   if(s.curling){folds++;largest=Math.max(largest,s.R-s.join);}
   sections++;
  }
 }
}
console.log({sections,folds,largestHollow:largest,physicalFloorSamples:lower});
assert.ok(folds>100&&largest>1.1);
