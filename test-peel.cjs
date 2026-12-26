const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=__dirname,Surf=require(path.join(dir,'ocean')),env={Surf};
vm.createContext(env);vm.runInContext(fs.readFileSync(process.argv[2]||path.join(dir,'water.js'),'utf8')+'\nthis.section=makePlungingSection;',env);
let deltas=[],world=[],height=[],ridge=[],accel=[],temporal=[],fold=0,wide=0,hollow=0,peak=0,shoulder=0,count=0;
for(const seed of [0,1,8,27,88]){
 const sea=new Surf.Ocean('wedge',seed);const prevs=[];
 for(let t=0;t<12;t+=.25){
  sea.advance(.25);let prev=null,prevDelta=null;
  for(let i=0;i<=84;i++){
   const z=sea.time*9.36-11+i*.4,s=env.section(sea,z,sea.time),tip=s.point(.63,sea.height(s.cx+.63,z)),cur={x:tip.x,y:tip.y,R:s.R,alpha:s.alpha,cx:s.cx,h:s.h};
   count++;if(s.curling){fold++;hollow+=s.R-s.join;if(s.R-s.join>2)wide++}peak=Math.max(peak,s.R-s.join);
   if(s.l.wedge>.5&&s.R<1.5)shoulder++;
   if(prev){
    const dr=cur.R-prev.R;
    if(Math.max(cur.alpha,prev.alpha)>.1){
     deltas.push(Math.abs(dr));world.push(Math.abs(cur.x-prev.x));height.push(Math.abs(cur.y-prev.y));ridge.push(Math.abs(cur.cx-prev.cx));
     if(prevDelta!==null)accel.push(Math.abs(dr-prevDelta));
    }
    prevDelta=dr;
   }
   if(prevs[i]&&Math.max(cur.alpha,prevs[i].alpha)>.1)temporal.push(Math.abs(cur.R-prevs[i].R));
   prevs[i]=cur;prev=cur;
  }
 }
}
const stat=a=>{a.sort((a,b)=>a-b);return {avg:+(a.reduce((s,v)=>s+v,0)/a.length).toFixed(3),p95:+a[Math.floor(a.length*.95)].toFixed(3),p99:+a[Math.floor(a.length*.99)].toFixed(3),max:+a.at(-1).toFixed(3),over1:a.filter(x=>x>1).length}};
console.log({count,fold,wide,hollow:+(hollow/fold).toFixed(3),peak,shoulder,deltas:stat(deltas),world:stat(world),height:stat(height),ridge:stat(ridge),accel:stat(accel),temporal:stat(temporal)});
// 0.4 m cross-row samples, five deterministic swells, the moving
// 33.6 m rider window.  The previous independent row closure had 350
// width jumps > 1 m, a maximum 3.096 m and a p99 acceleration of 1.683 m.
assert.ok(deltas.every(x=>x<1),'no sudden metre-scale jumps between neighbouring lip rows');
assert.ok(stat(accel).p99<.40,'curvature of the peeling mouth is continuous');
assert.ok(stat(world).max<1.6,'tip remains continuous in world coordinates');
assert.ok(stat(temporal).p95<2.0,'rider-relative 250ms changes are bounded');
assert.ok(fold>8500&&wide>5500&&peak>3.1&&hollow/fold>2.1,'retain long, wide hollow sections');
assert.ok(shoulder>250,'reflected wedge still opens into an unbroken shoulder');
