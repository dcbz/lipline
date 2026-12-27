const fs=require('fs'),zlib=require('zlib'),crypto=require('crypto'),assert=require('node:assert/strict');
global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.4);const expected={'aframe':'3327eb432432543035abc009d0565559760b42e4081cfab46860e64c4c38136d','aframe-1035':'6206704e2a6c30bc313dc6ca66ac99779a5a16ee234b80577a6ac9ee38cd456e','aframe-107':'65693f5f19deeb637f38cd39fc93d35c2c1f60bafe90b62f6ef5b763b5f60e96'};
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
function arrays(d){
 const h=crypto.createHash('sha256');
 for(const f of d.frames)for(const a of [f.p,Uint32Array.from(f.ix),f.support,f.aperture,f.velocity.values,f.top,f.aeration,f.droplets]){
  h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
 }
 return h.digest('hex');
}
(async()=>{
 for(const stem of Object.keys(expected)){
  const old=fs.readFileSync('wave-assets/cfd/'+stem+'.cfd.gz'),compact=fs.readFileSync('wave-assets/cfd/'+stem+'.cfd3.gz');
  const baseline=C.decodeBundle(ab(zlib.gunzipSync(old))),hash=arrays(baseline);assert.equal(hash,expected[stem]);
  let d=C.decodeBundle(ab(zlib.gunzipSync(compact)));assert.equal(arrays(d),hash);assert.deepEqual(d.frames.map(f=>f.rows),baseline.frames.map(f=>f.rows));assert.ok(new C.RecordedOcean(d).rampGuide,'fingerprint unchanged');d=null;
  for(const b of [old,compact]){
    const a=await C.decodeBundleStream(ab(b));assert.equal(arrays(a),hash);assert.deepEqual(a.frames.map(f=>f.rows),baseline.frames.map(f=>f.rows));assert.ok(new C.RecordedOcean(a).rampGuide);
  }
  console.log(stem,hash,'original',old.length,'compact',compact.length,'exact geometry/indices/support/aperture/velocities/spray and rows');
 }
 const tiny=ab(fs.readFileSync('wave-assets/cfd/aframe.cfd3.gz').subarray(0,1000));await assert.rejects(C.decodeBundleStream(tiny));console.log('truncated stream rejected');
})().catch(e=>{console.error(e);process.exitCode=1;});
