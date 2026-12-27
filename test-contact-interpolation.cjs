const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib');
global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(Number(process.env.SCALE||2.4));
const b=zlib.gunzipSync(fs.readFileSync(process.env.PACKED||__dirname+'/wave-assets/cfd/aframe.cfd.gz'));
const d=C.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));d.swell='aframe';
const sea=new C.RecordedOcean(d);
let steep=0,closed=0,largest=0;
for(let q=0;q<d.frames.length-1;q+=2){
 const f=d.frames[q],g=d.frames[q+1],t0=f.time*C.timeScale,t1=g.time*C.timeScale;
 for(let zr=-3;zr<20;zr+=1.5)for(let xr=-11;xr<7;xr+=.5){
  const x=C.worldX(xr),z=C.worldZ(zr);
  // Rock and empty cells have no liquid triangle; their raster fallback
  // is not a pair of measured continuous water interfaces.
  if(sea.hitsBreakwall(x,z)||!C.contactExact(d,f,x,z)||!C.contactExact(d,g,x,z))continue;
  sea.time=t0;sea.frame=f;const a=sea.height(x,z),aa=sea.aperture(x,z),ua=sea.airHeight(x,z);
  sea.time=t1;sea.frame=g;const h=sea.height(x,z),ab=sea.aperture(x,z),ub=sea.airHeight(x,z);
  if(Math.abs(a-h)>.65&&ua-a<.40&&ub-h<.40){
    // Four interior instants must trace the same two measured skins,
    // not switch abruptly to the nearest saved frame.
    for(const k of [.2,.4,.6,.8]){
      sea.time=t0+(t1-t0)*k;sea.frame=k<=.5?f:g;
      assert.ok(Math.abs(sea.height(x,z)-(a+(h-a)*k))<1e-5);
    }
    steep++;largest=Math.max(largest,Math.abs(a-h));
  }else if(aa>.70&&ab<.12&&Math.abs(a-h)>.45){
    sea.time=t0+(t1-t0)*.8;sea.frame=g;
    assert.ok(Math.abs(sea.height(x,z)-h)<1e-5,'closed roof cannot be interpolated into a fake riding skin');
    closed++;
  }
 }
}
console.log({steep,closed,largest});
assert.ok(steep>20&&closed>0,'real recorded samples include both fast faces and actual lip closures');
