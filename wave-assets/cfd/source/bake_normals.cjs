// Precompute the exact same area-weighted vertex normals Three.js
// computes during playback, using the quantized physical mesh's winding.
// Signed normalized bytes preserve the rendered direction without
// changing any physical vertex, triangle, support or contact sample.
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),THREE=require(path.join(root,'three.min.js'));global.Surf=require(path.join(root,'ocean.js'));
const CFD=require(path.join(root,'cfd-wave.js')),stem=process.argv[2]||'aframe';
const file=path.join(root,'wave-assets/cfd',stem+'.cfd.gz'),bytes=zlib.gunzipSync(fs.readFileSync(file));
const data=CFD.decodeBundle(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const header=Buffer.alloc(8);header.write('NRM1',0);header.writeUInt32LE(data.frames.length,4);
const parts=[header];let worst=0,vertices=0;
for(const f of data.frames){
 const pos=new Float32Array(f.n*3),ix=new Uint32Array(f.ix.length);
 for(let i=0;i<f.n;i++){pos[3*i]=f.p[3*i]*.001;pos[3*i+1]=f.p[3*i+1]*.001;pos[3*i+2]=-f.p[3*i+2]*.001;}
 for(let i=0;i<ix.length;i+=3){ix[i]=f.ix[i];ix[i+1]=f.ix[i+2];ix[i+2]=f.ix[i+1];}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setIndex(new THREE.BufferAttribute(ix,1));geo.computeVertexNormals();
 const a=geo.attributes.normal.array,out=Buffer.alloc(a.length);
 for(let i=0;i<a.length;i++){const v=Math.max(-127,Math.min(127,Math.round(a[i]*127)));out.writeInt8(v,i);worst=Math.max(worst,Math.abs(v/127-a[i]));}
 const h=Buffer.alloc(8);h.writeUInt32LE(f.frame,0);h.writeUInt32LE(f.n,4);parts.push(h,out);vertices+=f.n;geo.dispose();
}
const out=zlib.gzipSync(Buffer.concat(parts),{level:6});fs.writeFileSync(path.join(root,'wave-assets/cfd',stem+'-normals.gz'),out);
console.log({frames:data.frames.length,vertices,componentError:worst,compressedBytes:out.length});
