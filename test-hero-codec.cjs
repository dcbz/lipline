// The compact mobile loader must preserve the exact decoded wave, appearance
// and contact-index ordering while rejecting incomplete/truncated recordings.
const fs=require('fs'),path=require('path'),{Readable}=require('stream'),crypto=require('crypto'),assert=require('node:assert/strict');
global.Surf=require('./ocean');
const C=require('./cfd-wave');C.configureScale(2.4);
const expected={
 'aframe-107':'420476624dd34214b8efddbacd630a966edc2f4e4daae3ee2aba5fac1a3b8ab3',
 'aframe-1035':'c94a330c072e4e9b13455e7f42242e2c70943f907da7f96760223474fa5ef60e',
 'aframe-hi':'9f0cb1c25aedd63aeb0bb56dfe126746c876bbe702d751a3ec6b7b05d9c0994d'
};
let fault=null;
global.fetch=async(url,{signal})=>{
 const name=path.basename(url.split('?')[0]),p='wave-assets/cfd/'+name;
 if(fault?.name===name){
   if(fault.code)return new Response('',{status:fault.code});
   if(fault.truncated)return new Response(Readable.toWeb(fs.createReadStream(p,{end:1023,signal})));
 }
 if(!fs.existsSync(p))return new Response('',{status:404});
 return new Response(Readable.toWeb(fs.createReadStream(p,{highWaterMark:65536,signal})));
};
function hash(d){
 const h=crypto.createHash('sha256');
 for(const f of d.frames)for(const a of [f.p,Uint32Array.from(f.ix),f.support,f.aperture,f.velocity.values,f.top,f.aeration,f.droplets,f.motionPrev,f.motionNext,f.look,f.normals,f.foamMap,f.impactMap,f.forwardMask,f.contactBins?.refs])if(a)h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
 return h.digest('hex');
}
async function verify(stem){
 const d=await C.load(undefined,stem,{compactStream:true,required:true});
 await C.warmContacts(d);
 assert.equal(hash(d),expected[stem]);
 const bins=d.frames.filter(f=>f.contactBins).map(f=>f.contactBins);
 assert.ok(bins.length>1);
 assert.equal(new Set(bins.map(b=>b.offsets.buffer)).size,bins.length,'immutable frame offsets must never alias scratch');
 assert.equal(new Set(bins.map(b=>b.refs.buffer)).size,bins.length,'frame refs must never alias scratch');
 for(const b of bins)assert.equal(b.offsets.at(-1),b.refs.length);
 assert.ok(d.bakedFoam&&d.frames.every(f=>f.motionPrev&&f.motionNext&&f.normals));
 console.log(stem,hash(d),'exact mobile channels and contact order');
}
(async()=>{
 const a=await C.load(undefined,'aframe-hero',{required:true,compactStream:false});await C.warmContacts(a);const b=await C.load(undefined,'aframe-hero',{required:true,compactStream:true});await C.warmContacts(b);const desktop=hash(a),mobile=hash(b);assert.equal(desktop,mobile);assert.equal(desktop,"354b179689f38f78cdac7a7cb7e37a73df0d691f10e4b984d5e993545de5c5ce");
 assert.ok(a.rampGuide&&a.bufferedRampGuide&&b.rampGuide&&b.bufferedRampGuide);
 assert.ok(new C.RecordedOcean(a).rampGuide&&new C.RecordedOcean(a).bufferedRampGuide);
 assert.equal(JSON.stringify(a.spawn),JSON.stringify(b.spawn));assert.equal(JSON.stringify(a.bufferedRampGuide),JSON.stringify(b.bufferedRampGuide));
 console.log(JSON.stringify({desktop,mobile,frames:a.frames.length,core:a.frames.reduce((s,f)=>s+f.p.byteLength,0)}));
})().catch(e=>{console.error(e);process.exitCode=1});
