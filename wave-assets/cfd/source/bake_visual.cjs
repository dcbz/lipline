// Precompute paint/optical channels from exact recorded mesh and flow.
// Geometry, support, aperture and collision remain completely untouched.
// The visual byte archive is optional and only used at the matching scale.
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path');
const base=path.resolve(__dirname,'../../..');
global.Surf=require(path.join(base,'ocean.js'));
const C=require(path.join(base,'cfd-wave.js')),Foam=require(path.join(base,'cfd-foam.js'));
const [source,out,scaleArg,forwardDir]=process.argv.slice(2),scale=Number(scaleArg||2.4);C.configureScale(scale);
const bytes=zlib.gunzipSync(fs.readFileSync(source)),data=C.decodeBundle(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));data.swell=path.basename(source).startsWith('hollow')?'hollow':path.basename(source).startsWith('aframe')?'aframe':undefined;Foam.build(data);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),u8=x=>Math.round(clamp(x)*255),long=data.bounds[3]>11;
const head=Buffer.alloc(12);head.write(forwardDir?'LOK3':'LOK2');head.writeUInt32LE(data.frames.length,4);head.writeFloatLE(scale,8);
const chunks=[head];
for(let fi=0;fi<data.frames.length;fi++){
 const f=data.frames[fi],prev=data.frames[Math.max(0,fi-2)],look=Buffer.alloc(f.n*8);
 for(let i=0;i<f.n;i++){
  const x=C.worldX(f.p[i*3]*.001),y=f.p[i*3+1]*.001*scale,z=C.worldZ(f.p[i*3+2]*.001);
  const base=C.field(data,f,x,z,f.support),ap=C.field(data,f,x,z,f.aperture),old=C.field(data,prev,x,z,prev.aperture),dy=Math.max(0,y-base),impact=clamp((old-ap)*2.1)*clamp(old/.9);
  const collapse=C.foamAt(data,C.fieldRow(data,f,z),x,z),crest=clamp(dy/.6),near=clamp(1-Math.abs(y-base)/.55),v=C.velocity(f,x,z),thin=f.aeration?f.aeration[i]/255:0;
  const top=C.field(data,f,x,z,f.top),depth=ap>.15&&dy>.12?Math.max(.08,top-base-ap):Math.max(.4,Math.min(4.8,base+3.5));
  const foam=long?Math.min(1.9,.55*impact*near*(1-clamp(ap/.7))+.18*crest*clamp(Math.abs(v.uy)/2)*clamp((1.5-depth)/1.25)+.12*collapse*near*(1-clamp(ap/.8))+thin*crest*.92*clamp((1.25-depth)/.85)):
    Math.min(1.9,.62*impact*near+.42*crest*clamp(Math.abs(v.uy)/2)+.26*collapse*near+thin*crest*1.05);
  const k=i*8;look[k]=u8(foam/1.9);look[k+1]=u8(crest);look[k+2]=u8(crest*clamp(ap/.8));look[k+3]=u8(ap/.9);
  look.writeUInt16LE(Math.round(clamp(depth*1000,0,65535)),k+4);look.writeUInt16LE(Math.round(clamp(dy*1000,0,65535)),k+6);
 }
 const n=f.velocity.nx*f.velocity.nz,h=Buffer.alloc(12);h.writeUInt32LE(f.frame,0);h.writeUInt32LE(f.n,4);h.writeUInt32LE(n,8);chunks.push(h,look,Buffer.from(f.foamMap),Buffer.from(f.impactMap));
 if(forwardDir){const forward=fs.readFileSync(path.join(forwardDir,'forward-'+String(f.frame).padStart(3,'0')+'.bin'));if(forward.length!==data.supportGrid[0]*data.supportGrid[1])throw Error('Forward mask size');chunks.push(forward);}
}
const packed=zlib.gzipSync(Buffer.concat(chunks),{level:6});fs.writeFileSync(out,packed);console.log(out,packed.length,'bytes',data.frames.length,'frames; scale',scale);
