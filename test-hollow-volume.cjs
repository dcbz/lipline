const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Surf=require('./ocean');
const path=process.argv[2]||__dirname+'/water.js',env={Surf};vm.createContext(env);vm.runInContext(fs.readFileSync(path,'utf8')+'\nthis.section=makePlungingSection;',env);
let areas=[],widths=[],gaps=[],over=0,sections=0;
for(const seed of [0,1,8,27,88]){
 const sea=new Surf.Ocean('wedge',seed);
 for(let t=0;t<11;t+=.5){
  sea.advance(.5);
  for(let z=sea.time*9.36-8;z<sea.time*9.36+16;z+=1.2){
   const s=env.section(sea,z,sea.time);if(!s.curling)continue;
   // Integral of the actual air cross-section UNDER the returning
   // lip and ABOVE the solved riding face, not just lip reach.
   let last=null,area=0,gap=0;
   for(let i=0;i<=72;i++){
    const q=.63+(s.join-.63)*i/72,p=s.point(q,sea.height(s.cx+q,z)),h=Math.max(0,p.y-sea.height(p.x,z));
    // Signed dx subtracts the curved offshore return rather than
    // double-counting the pocket when the inner wall bends back.
    if(last)area+=(last.h+h)*.5*(last.x-p.x);
    if(p.x-s.cx>=2.15&&p.x-s.cx<=3.25)gap=Math.max(gap,h);
    last={x:p.x,h};
   }
   areas.push(area);widths.push(s.R-s.join);gaps.push(gap);over+=area>4.5&&gap>1.35;sections++;
  }
 }
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;const pct=(a,p)=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length*p)];
console.log({sections,areaMean:mean(areas),areaMedian:pct(areas,.5),area90:pct(areas,.9),widthMean:mean(widths),gapMean:mean(gaps),usable:over});
if(!process.argv[2])assert.ok(mean(areas)>6.7&&pct(areas,.5)>7.4&&mean(widths)>3.0&&over>1100,'genuine hollow area and rider-room, not a narrow falling lip');
