const fs=require('fs'),z=require('zlib'),a=require('node:assert/strict');global.Surf=require('./ocean');const C=require('./cfd-wave');C.configureScale(2.4);
const stems=require('./swell-transition').rotationIds;
const read=p=>{let b=z.gunzipSync(fs.readFileSync(p));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
(async()=>{for(const stem of stems){
 const base='wave-assets/cfd/'+stem,d=C.decodeBundle(read(base+'.cfd3.gz'));
 for(const [suffix,method,fields] of [['motion','decodeMotion',['motionPrev','motionNext']],['look','decodeLook',['look','foamMap','impactMap','forwardMask']],['normals','decodeNormals',['normals']]]){
   C[method](read(base+'-'+suffix+'.gz'),d);const old=d.frames.map(f=>fields.map(k=>f[k]));
   C[method](read(base+'-'+suffix+'-compact.gz'),d);
   for(let i=0;i<d.frames.length;i++)for(let j=0;j<fields.length;j++)a.deepEqual(d.frames[i][fields[j]],old[i][j],stem+' '+suffix+' '+i+' '+fields[j]);
 }
 const sizes=compact=>['motion','look','normals'].reduce((n,k)=>n+fs.statSync(base+'-'+k+(compact?'-compact':'')+'.gz').size,fs.statSync(base+'.cfd3.gz').size);
 console.log(stem,'exact match',sizes(false),sizes(true),'bytes',Math.round((1-sizes(true)/sizes(false))*100)+'% less');
}})().catch(e=>{console.error(e);process.exitCode=1});
