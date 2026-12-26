const assert = require('node:assert/strict');
const { Ocean, WALL, N, DX } = require('./ocean');
const sea=new Ocean('wedge'), open=new Ocean('wedge',0,false);
for (const s of [sea,open]) s.advance(4.5);
const x=-1,z=43;
const h=sea.at(sea.side.h,x,z), absent=open.at(open.side.h,x,z);
const u=sea.at(sea.side.u,x,z),v=sea.at(sea.side.v,x,z),mu=sea.at(sea.main.u,x,z),mv=sea.at(sea.main.v,x,z);
const angle=Math.acos((u*mu+v*mv)/(Math.hypot(u,v)*Math.hypot(mu,mv)))*180/Math.PI;
console.log('Reflected intersection', {height:h,absorbing:absent,offshoreFlux:u,alongWallFlux:v,crossingAngle:angle});
assert.ok(h>.9&&Math.abs(absent)<.12);
assert.ok(u<-3&&v>1.2,'offshore reflection retains forward along-wall transport');
assert.ok(mu>1&&mv>1&&angle>70&&angle<135,'meeting at an oblique angle, not head-on');
assert.ok(sea.sample(x,z).rebound>.75&&open.sample(x,z).rebound<.1);
// Two physical crests at the crossing section: left/main and a right-hand
// reflected shoulder, rather than an arbitrary decorative launch bump.
const l=sea.height(-6.25,44),w=sea.height(-1.25,44),without= open.height(-1.25,44);
assert.ok(l>1.8 && w>1.4 && w>without+.55);
console.log('A-frame main/side shoulder elevations',l.toFixed(2),w.toFixed(2),'m; wall-off secondary',without.toFixed(2));

for(let k=N-1;k<sea.side.u.length-N;k+=N)assert.equal(sea.side.u[k],0);
const blank=new Ocean('right');for(const layer of [blank.side,blank.main])for(const a of Object.values(layer))a.fill(0);blank.advance(2);
assert.ok(blank.h.every(v=>v===0));
for(const s of [sea,open]){s.advance(9);assert.ok(s.h.every(v=>Number.isFinite(v)&&Math.abs(v)<4.8));assert.ok(s.depth.every(d=>Math.sqrt(2*9.81*d)/30<DX));}
console.log('Oblique reflection, absorbing edge, flat water and stability OK');
