const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib'),crypto=require('crypto'),{performance}=require('node:perf_hooks');
global.Surf=require('./ocean');const CFD=require('./cfd-wave'),F=require('./cfd-foam');CFD.configureScale(2.4);
const bytes=p=>{const b=zlib.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const hash=d=>{const h=crypto.createHash('sha256');for(const f of d.frames){h.update(f.foamMap);h.update(f.impactMap)}return h.digest('hex')};
for(const stem of ['aframe-107','aframe-1035','aframe']){
 const d=CFD.decodeBundle(bytes('wave-assets/cfd/'+stem+'.cfd.gz'));d.swell='aframe';CFD.decodeLook(bytes('wave-assets/cfd/'+stem+'-look.gz'),d);
 const before=hash(d),start=performance.now();F.build(d);const ms=performance.now()-start;
 assert.equal(hash(d),before,'baked advected foam/merged map must be unchanged');
 let count=0,mismatch=0,wallOnly=0,lipOnly=0,both=0,maxDelta=0,lip=0,wall=0;
 for(const f of d.frames)for(let k=0;k<f.impactMap.length;k++){
  const m=f.impactMap[k],l=f.lipImpactMap[k],w=f.wallImpactMap[k];count++;
  const delta=Math.abs(m-Math.max(l,w));maxDelta=Math.max(maxDelta,delta);mismatch+=delta>1;
  if(l||w){lip+=l;wall+=w;if(l&&w)both++;else if(l)lipOnly++;else wallOnly++;}
 }
 console.log({stem,count,mismatch,maxDelta,wallOnly,lipOnly,both,lip,wall,ms:Math.round(ms),hash:before});
 assert.ok(wallOnly>0&&lipOnly>0);assert.equal(mismatch,0,'split must reproduce original combined injection');
}
