// Verify stronger impact emitters are grounded in actual measured contact,
// not a fabricated wall of spray, and leave baked appearance/physics alone.
const fs=require('fs'),z=require('zlib'),assert=require('node:assert/strict');global.Surf=require('./ocean');const C=require('./cfd-wave'),New=require('./cfd-foam');
C.configureScale(2.4);const read=p=>{let b=z.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
for(const stem of ['aframe-hi','aframe-sidewash']){
 const b='wave-assets/cfd/'+stem,d=C.decodeBundle(read(b+'.cfd.gz'));d.swell='aframe';C.decodeLook(read(b+'-look.gz'),d);
 const before=d.frames.map(f=>({foam:Buffer.from(f.foamMap),impact:Buffer.from(f.impactMap),support:Buffer.from(f.support.buffer,f.support.byteOffset,f.support.byteLength).slice()}));
 New.build(d,{pressureImpact:false});const old=d.frames.map(f=>({lip:f.lipImpactMap.slice(),wall:f.wallImpactMap.slice()}));d.splitFoam=false;
 const t=performance.now();New.build(d);const ms=performance.now()-t;
 const [x0,x1,z0,z1]=d.bounds,[nx,nz]=d.supportGrid;
 let extra=0,oldStrong=0,newStrong=0;
 const field=(f,x,z,k)=>C.field(d,f,C.worldX(x),C.worldZ(z),f[k])/C.scale;
 for(let j=0;j<d.frames.length;j++){
  const f=d.frames[j],v=f.velocity,p=d.frames[j-1];
  assert.deepEqual(Buffer.from(f.foamMap),before[j].foam);assert.deepEqual(Buffer.from(f.impactMap),before[j].impact);
  assert.deepEqual(f.wallImpactMap,old[j].wall);
  assert.deepEqual(Buffer.from(f.support.buffer,f.support.byteOffset,f.support.byteLength),before[j].support);
  for(let k=0;k<f.lipImpactMap.length;k++) {
   const a=f.lipImpactMap[k],oldA=old[j].lip[k];oldStrong+=oldA>=61;newStrong+=a>=61;
   if(a<=oldA+1)continue;assert.ok(p,"no new emitters on first frame");extra++;
   const x=v.x+k%v.nx*v.step,z=v.z+Math.floor(k/v.nx)*v.step,row=Math.max(0,Math.min(nz-1,Math.round((z-z0)/d.dz)));
   const dp=(v.values[k*5+4]-p.velocity.values[k*5+4])*.01,dh=field(f,x,z,'support')-field(p,x,z,'support');
   const gap=field(f,x,z,'aperture'),prior=field(p,x,z,'aperture'),wall=d.wall;
   const wallDistance=(z-wall.rawZ0-wall.slope*(x-wall.rawX0))/Math.hypot(1,wall.slope);
   assert.ok(prior>.59&&gap<.31&&dh>.11&&dp>1.49&&wallDistance>1.6&&Math.abs(x-p.rows[row].endX)<1.06,JSON.stringify({x,z,prior,gap,dp,dh,wallDistance}));
  }
 }
 assert.ok(extra>=200&&newStrong>oldStrong*1.05);
 console.log({stem,extra,oldStrong,newStrong,buildMs:Math.round(ms)});
}
