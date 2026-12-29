// Lossless companion codec for mobile downloads. All quantized motion,
// appearance and normals are restored byte-for-byte by cfd-wave.js.
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const stems=process.argv.slice(2);if(!stems.length)throw Error('Specify recording stem(s)');
for(const stem of stems){
 const raw=zlib.gunzipSync(fs.readFileSync(path.join(root,stem+'.cfd.gz')));
 const manifest=JSON.parse(raw.subarray(8,8+raw.readUInt32LE(4))),grid=manifest.supportGrid[0]*manifest.supportGrid[1];
 for(const [type,magic,old,channels,header] of [['motion','MOT2','MOT1',3,8],['look','LOK4','LOK3',8,12],['normals','NRM2','NRM1',3,8]]){
   const file=path.join(root,stem+'-'+type+'.gz'),original=fs.readFileSync(file),b=zlib.gunzipSync(original);
   if(b.toString('ascii',0,4)!==old)throw Error('Unexpected companion '+file);
   const dest=Buffer.from(b);dest.write(magic,0);
   const count=b.readUInt32LE(4);let at=header;
   for(let f=0;f<count;f++){
    const n=b.readUInt32LE(at+4),cells=type==='look'?b.readUInt32LE(at+8):0;at+=type==='look'?12:8;
    if(type==='motion'){
     for(let branch=0;branch<2;branch++){
      const m=n*3,prev=[0,0,0];for(let i=0;i<m;i++){const x=b.readInt16LE(at+i*2),delta=x-prev[i%3],v=(delta<<1)^(delta>>31);prev[i%3]=x;if(v<0||v>65535)throw Error('Motion predictor overflow');dest[at+i]=v&255;dest[at+i+m]=v>>>8;}at+=m*2;
     }
    }else{
     const prev=new Uint8Array(channels);
     for(let j=0;j<n;j++)for(let k=0;k<channels;k++){const v=b[at+j*channels+k];dest[at+k*n+j]=type==='normals'?(v-prev[k])&255:v;prev[k]=v;}
     at+=n*channels;
     if(type==='look')at+=cells*2+grid;
    }
   }
   if(at!==b.length)throw Error('Invalid archive length');
   // Compression level six keeps producing a portable gzip stream, with
   // substantial savings from the predictor rather than expensive decoding.
   const packed=zlib.gzipSync(dest,{level:6});
   fs.writeFileSync(path.join(root,stem+'-'+type+'-compact.gz'),packed);
   console.log(stem,type,original.length,packed.length,Math.round(100*packed.length/original.length)+'%');
 }
}
