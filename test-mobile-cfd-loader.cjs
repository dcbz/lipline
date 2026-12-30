// The compact mobile loader must preserve the exact decoded wave, appearance
// and contact-index ordering while rejecting incomplete/truncated recordings.
const fs=require('fs'),path=require('path'),{Readable}=require('stream'),crypto=require('crypto'),assert=require('node:assert/strict');
global.Surf=require('./ocean');
const C=require('./cfd-wave');C.configureScale(2.4);
const expected={
 'aframe-107':'420476624dd34214b8efddbacd630a966edc2f4e4daae3ee2aba5fac1a3b8ab3',
 'aframe-1035':'c94a330c072e4e9b13455e7f42242e2c70943f907da7f96760223474fa5ef60e',
 'aframe-hi':'9f0cb1c25aedd63aeb0bb56dfe126746c876bbe702d751a3ec6b7b05d9c0994d',
 'aframe-sidewash':'e872ca41efd99a479871b495dbbe2e590200ea82cb16b5c96ff8676207b2406a',
 'aframe-multi':'d319cb248e5f0ce6e1c8ec16aaddd67a948d62d8fcd6401a5c4bd29ccc5502cb'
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
 // Independent desktop decode establishes the canonical appearance,
 // flow, mesh and contact-order digest for the new physical recording.
 const desktop=await C.load(undefined,'aframe-hi',{required:true,compactStream:false});await C.warmContacts(desktop);
 assert.equal(hash(desktop),expected['aframe-hi']);
 const multi=await C.load(undefined,'aframe-multi',{required:true,compactStream:false});await C.warmContacts(multi);assert.equal(hash(multi),expected['aframe-multi']);
 for(const stem of Object.keys(expected))await verify(stem);

 for(const mode of [{name:'aframe-107-motion.gz',code:503},{name:'aframe-1035-look.gz',truncated:true},{name:'aframe-107-normals.gz',truncated:true},{name:'aframe-1035.cfd3.gz',truncated:true}]){
   fault=mode;const stem=mode.name.startsWith('aframe-107')?'aframe-107':'aframe-1035';
   await assert.rejects(C.load(undefined,stem,{compactStream:true,required:true}));
 }
 fault={name:'aframe-107.cfd3.gz',code:404};await verify('aframe-107');
 console.log('Missing or truncated companion and physical streams reject; compact 404 recovers the exact legacy wave');
})().catch(e=>{console.error(e);process.exitCode=1});
