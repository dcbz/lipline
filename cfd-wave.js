// Offline CFD recorded-wave playback. All geometry, board support and roof
// use the same quantized water/air interface. No analytic lip or ramp.
const CFDWave=(()=>{
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
  const smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
  let S=1.30, OX=-2, OZ=20, TIME=Math.sqrt(S);
  // Uniform Froude similitude: enlarge the physical wave and domain
  // together; the water remains the recorded volume, no axis stretch.
  function configureScale(s=1.30){S=clamp(s,1.30,2.6);TIME=Math.sqrt(S);OX=S>2.2?13.8-8*S:-2-(S-1.30)*2;OZ=20+Math.max(0,S-1.9)*6;return S;}

  const rawX=x=>(x-OX)/S,rawZ=z=>(z-OZ)/S,worldX=x=>OX+x*S,worldZ=z=>OZ+z*S;
  let source=null;
  // Recordings are from the same tank, reef, wall and beach. Their
  // incident swell and measured geometry differ. Keep the gameplay/render
  // profile "aframe" separate from the archive identity.
  const isWedgeRecording=stem=>/^aframe(?:-[a-z0-9]+)?$/.test(stem);
  function makeRotation(ids,random=Math.random){
    const entries=[...new Set(ids)];
    if(!entries.length||entries.some(id=>!isWedgeRecording(id)))throw new Error('Invalid wedge recording set');
    let bag=[];
    return {next(current){
      if(entries.length===1)return entries[0];
      if(!bag.length){
        bag=entries.slice();
        for(let i=bag.length-1;i>0;i--){let j=Math.min(i,Math.floor(random()*(i+1)));[bag[i],bag[j]]=[bag[j],bag[i]];}
      }
      if(bag[0]===current&&bag.length>1)[bag[0],bag[1]]=[bag[1],bag[0]];
      if(bag[0]===current)bag.push(...entries.filter(id=>id!==current));
      if(bag[0]===current)[bag[0],bag[1]]=[bag[1],bag[0]];
      return bag.shift();
    }};
  }
  function decode(bytes){
    const v=new DataView(bytes),n=v.getUint32(0,true),m=v.getUint32(4,true);
    if(!n||m%3||bytes.byteLength!==8+n*6+m*4)throw Error('Invalid CFD mesh');
    return {n,p:new Int16Array(bytes,8,n*3),ix:new Uint32Array(bytes.slice(8+n*6))};
  }
  // Reversible byte-plane + integer delta transform. CFD3 retains every
  // quantized coordinate, topology index, support, aperture, velocity,
  // elevation and spray value; no mesh simplification.
  function unshuffle(bytes,width,cols=0,prior=null){
    const n=bytes.length/width;if(!Number.isInteger(n))throw Error('Invalid CFD plane length');
    const out=width===2?new Uint16Array(n):new Uint32Array(n);
    const mask=width===2?0xffff:0xffffffff;
    for(let i=0;i<n;i++){
      let x=bytes[i]|bytes[i+n]<<8;
      if(width===4)x=(x|bytes[i+n*2]<<16|bytes[i+n*3]<<24)>>>0;
      if(cols&&i>=cols)x=(x+out[i-cols])&mask;
      out[i]=x;
    }
    // Undo spatial difference before adding the previous frame, not
    // after each cell, otherwise the predictor includes prior cells.
    if(prior){const a=width===2?new Uint16Array(prior):new Uint32Array(prior);if(a.length===n)for(let i=0;i<n;i++)out[i]+=a[i];}
    return out;
  }
  function restoreBlock(block,mode,j,prior){
    if(mode==='raw')return block;
    const a=new Uint8Array(block);
    if(j===0){
      if(mode!=='delta'&&mode!=='shuffle')throw Error('Invalid CFD mesh transform');
      const v=new DataView(block),n=v.getUint32(0,true),m=v.getUint32(4,true);
      if(!n||m%3||block.byteLength!==8+n*6+m*4)throw Error('Invalid encoded CFD mesh');
      const p=unshuffle(a.subarray(8,8+n*6),2,mode==='delta'?3:0);
      const ix=unshuffle(a.subarray(8+n*6),4,mode==='delta'?1:0);
      const out=new ArrayBuffer(block.byteLength),b=new Uint8Array(out);
      b.set(a.subarray(0,8));b.set(new Uint8Array(p.buffer),8);b.set(new Uint8Array(ix.buffer),8+n*6);return out;
    }
    if(!['shuffle','spatial','temporal','spatiotemporal'].includes(mode)||![1,2,3,4,6].includes(j))throw Error('Invalid CFD channel transform');
    const header=j===3?20:0,cols=(mode==='spatial'||mode==='spatiotemporal')?(j===3?5:j===6?4:1):0;
    const prev=mode.includes('temporal')&&prior?.byteLength===block.byteLength?(header?prior.slice(header):prior):null;
    const x=unshuffle(a.subarray(header),2,cols,prev);
    if(!header)return x.buffer;
    const out=new Uint8Array(block.byteLength);out.set(a.subarray(0,header));out.set(new Uint8Array(x.buffer),header);return out.buffer;
  }
  function recordedFrame(f,blocks,unit,spray,compactStorage=false){
    const q={...f,...decode(blocks[0]),support:new Int16Array(blocks[1]),aperture:new Uint16Array(blocks[2]),velocity:decodeVelocity(blocks[3]),top:new Int16Array(blocks[4])};
    if(spray){q.aeration=new Uint8Array(blocks[5]);q.droplets=new Int16Array(blocks[6]);if(q.aeration.length!==q.n||q.droplets.length%4)throw Error('Invalid CFD spray channels');}
    if(unit!==1){q.p=Int32Array.from(q.p,n=>n*unit);if(q.droplets)q.droplets=Int32Array.from(q.droplets,n=>n*unit);}
    // Stored vertex counts fit a 16-bit index on this recording. Keep
    // numeric indices exactly; the renderer already copies into its own pool.
    if(compactStorage&&q.n<=65536&&q.ix.every(i=>i<q.n))q.ix=Uint16Array.from(q.ix);
    return q;
  }
  function checkFormat(magic,manifest){
    if(![0x43464431,0x43464432,0x43464433].includes(magic))throw Error('Invalid recorded CFD archive');
    const unit=manifest.meshUnitMM||1;
    if(unit!==1&&unit!==2)throw Error('Unsupported CFD mesh precision');
    if(!Array.isArray(manifest.frames)||!manifest.frames.length||manifest.frames.length>500)throw Error('Invalid CFD frame count');
    if(magic===0x43464433&&(!Array.isArray(manifest.losslessCodec)||manifest.losslessCodec.length!==7))throw Error('Invalid CFD transform');
    return unit;
  }
  function restoreBlocks(blocks,manifest,prior,magic){
    if(magic!==0x43464433)return blocks;
    return blocks.map((b,i)=>restoreBlock(b,manifest.losslessCodec[i],i,prior?.[i]));
  }
  function decodeBundle(bytes){
    const d=new DataView(bytes),magic=d.getUint32(0,false);
    let at=8;const size=d.getUint32(4,true),manifest=JSON.parse(new TextDecoder().decode(bytes.slice(at,at+size)));at+=size;
    const unit=checkFormat(magic,manifest),spray=magic!==0x43464431;
    const next=()=>{const n=d.getUint32(at,true);at+=4;let b=bytes.slice(at,at+n);at+=n;if(b.byteLength!==n)throw Error('Truncated CFD archive');return b};
    let prior=null;
    const frames=manifest.frames.map(f=>{
      const blocks=restoreBlocks(Array.from({length:spray?7:5},next),manifest,prior,magic);
      prior=blocks;return recordedFrame(f,blocks,unit,spray);
    });
    if(at!==bytes.byteLength)throw Error('Unexpected CFD archive trailing bytes');
    return prepare({...manifest,frames,kind:'cfd'});
  }
  // Stream the decompressed archive one length-prefixed channel at a
  // time. Never materialize the entire ~107 MB uncompressed recording
  // alongside its decoded typed arrays on a phone.
  async function decodeBundleStream(compressed){
    const u=new Uint8Array(compressed,0,2);
    const gzip=u[0]===0x1f&&u[1]===0x8b;
    // Feed bounded views of the compressed archive instead of cloning
    // the entire ArrayBuffer into a Blob (which copies at construction).
    let pos=0;
    let input=new Uint8Array(compressed);
    const stream=new ReadableStream({pull(c){
      if(pos>=input.length){input=null;c.close();return;}
      const n=Math.min(input.length,pos+262144);c.enqueue(input.subarray(pos,n));pos=n;
    },cancel(){input=null;}});
    return decodeBundleReadable(stream,gzip);
  }
  async function decodeBundleReadable(stream,gzip=true){
    if(gzip){if(typeof DecompressionStream==='undefined')throw Error('Missing gzip decoder');stream=stream.pipeThrough(new DecompressionStream('gzip'));}
    const reader=stream.getReader();let chunk=new Uint8Array(0),offset=0;
    async function read(n){
      if(!Number.isInteger(n)||n<0||n>16000000)throw Error('Invalid CFD channel size');
      const out=new Uint8Array(n);let at=0;
      while(at<n){
        if(offset===chunk.length){const r=await reader.read();if(r.done)throw Error('Truncated streamed CFD archive');chunk=r.value;offset=0;}
        const take=Math.min(n-at,chunk.length-offset);out.set(chunk.subarray(offset,offset+take),at);at+=take;offset+=take;
      }
      return out.buffer;
    }
    try{
      const head=new DataView(await read(8)),magic=head.getUint32(0,false),size=head.getUint32(4,true);
      const manifest=JSON.parse(new TextDecoder().decode(await read(size))),unit=checkFormat(magic,manifest),spray=magic!==0x43464431;
      const frames=[];let prior=null;
      for(const f of manifest.frames){
        const input=[];for(let i=0;i<(spray?7:5);i++)input.push(await read(new DataView(await read(4)).getUint32(0,true)));
        const blocks=restoreBlocks(input,manifest,prior,magic);prior=blocks;frames.push(recordedFrame(f,blocks,unit,spray,true));
        if(frames.length%4===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(offset!==chunk.length||!(await reader.read()).done)throw Error('Unexpected streamed CFD trailing bytes');
      return prepare({...manifest,frames,kind:'cfd'});
    }finally{try{await reader.cancel();}catch{}}
  }
  // Compact companion predictors unpack in-place from one reusable
  // per-frame scratch array instead of cloning entire mobile archives.
  function restoreMotionPlanes(bytes,at,n,scratch){
    const raw=new Uint8Array(bytes,at,n*2);
    const tmp=scratch.subarray(0,n*2);tmp.set(raw);
    const dst=new Int16Array(bytes,at,n),prev=[0,0,0];
    for(let i=0;i<n;i++){
      const u=tmp[i]|tmp[i+n]<<8,delta=(u>>>1)^-(u&1),k=i%3;
      dst[i]=prev[k]+delta;prev[k]=dst[i];
    }
  }
  function restoreBytePlanes(bytes,at,n,channels,delta,scratch){
    const raw=new Uint8Array(bytes,at,n*channels),tmp=scratch.subarray(0,raw.length);tmp.set(raw);
    for(let c=0;c<channels;c++){
      let prev=0;for(let i=0;i<n;i++){const q=tmp[c*n+i],x=delta?(prev+q)&255:q;raw[i*channels+c]=x;prev=x;}
    }
  }
  function decodeMotion(bytes,data){
    const v=new DataView(bytes),magic=v.getUint32(0,false),compact=magic===0x4d4f5432;
    if((!compact&&magic!==0x4d4f5431)||v.getUint32(4,true)!==data.frames.length)throw Error('Invalid CFD motion archive');
    const scratch=compact?new Uint8Array(Math.max(...data.frames.map(f=>f.n))*6):null;
    let at=8;
    for(const f of data.frames){
      if(v.getUint32(at,true)!==f.frame||v.getUint32(at+4,true)!==f.n)throw Error('CFD motion frame mismatch');
      at+=8;if(compact)restoreMotionPlanes(bytes,at,f.n*3,scratch);f.motionPrev=new Int16Array(bytes,at,f.n*3);at+=f.n*6;if(compact)restoreMotionPlanes(bytes,at,f.n*3,scratch);f.motionNext=new Int16Array(bytes,at,f.n*3);at+=f.n*6;
    }
    if(at!==bytes.byteLength)throw Error('Invalid CFD motion archive length');
    return data;
  }
  function decodeLook(bytes,data){
    const v=new DataView(bytes);
    const magic=v.getUint32(0,false),compact=magic===0x4c4f4b34,forward=compact||magic===0x4c4f4b33;
    if((!forward&&magic!==0x4c4f4b32)||v.getUint32(4,true)!==data.frames.length)throw Error('Invalid CFD appearance archive');
    data.lookScale=v.getFloat32(8,true);let at=12;const scratch=compact?new Uint8Array(Math.max(...data.frames.map(f=>f.n))*8):null;
    for(const f of data.frames){
      const n=v.getUint32(at+4,true),cells=v.getUint32(at+8,true);
      if(v.getUint32(at,true)!==f.frame||n!==f.n||cells!==f.velocity.nx*f.velocity.nz)throw Error('CFD appearance frame mismatch');
      at+=12;if(compact)restoreBytePlanes(bytes,at,n,8,false,scratch);f.look=new Uint8Array(bytes,at,n*8);at+=n*8;
      f.foamMap=new Uint8Array(bytes,at,cells);at+=cells;
      f.impactMap=new Uint8Array(bytes,at,cells);at+=cells;
      if(forward){const nmask=data.supportGrid[0]*data.supportGrid[1];f.forwardMask=new Uint8Array(bytes,at,nmask);at+=nmask;}
    }
    if(at!==bytes.byteLength)throw Error('Invalid CFD appearance archive length');
    data.bakedFoam=true;return data;
  }
  function decodeNormals(bytes,data){
    const v=new DataView(bytes);
    const magic=v.getUint32(0,false),compact=magic===0x4e524d32;
    if((!compact&&magic!==0x4e524d31)||v.getUint32(4,true)!==data.frames.length)throw Error('Invalid CFD normal archive');
    let at=8;const scratch=compact?new Uint8Array(Math.max(...data.frames.map(f=>f.n))*3):null;
    for(const f of data.frames){
      if(v.getUint32(at,true)!==f.frame||v.getUint32(at+4,true)!==f.n)throw Error('CFD normal frame mismatch');
      at+=8;if(compact)restoreBytePlanes(bytes,at,f.n,3,true,scratch);f.normals=new Int8Array(bytes,at,f.n*3);at+=f.n*3;
    }
    if(at!==bytes.byteLength)throw Error('Invalid CFD normal archive length');return data;
  }
  async function warmContacts(data){
    if(!data.trackIncident)return;
    const from=(data.spawn?.t??0)-.12;
    let k=0;const scratch={};
    for(const f of data.frames){
      if(f.time<from)continue;
      // Build the same exact CSR index used by the contact solver and
      // camera once during loading, rather than in a live video frame.
      if(!f.contactBins)contactExact(data,f,worldX((data.bounds[0]+data.bounds[1])*.5),worldZ((data.bounds[2]+data.bounds[3])*.5),scratch);
      if(++k%8===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
  }
  async function unpack(bytes){
    const u=new Uint8Array(bytes,0,2);
    if(u[0]===0x1f&&u[1]===0x8b){
      if(typeof DecompressionStream==='undefined')throw Error('This browser cannot decompress the recorded wave');
      return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    return bytes;
  }
  // Prefetch only the compressed archive; do not hold two decoded oceans
  // during the ride on a memory-constrained phone.
  async function fetchSwell(base='wave-assets/cfd/',stem='bank',withMotion=true,options={}){
    const controller=new AbortController(),abort=()=>controller.abort();
    if(options.signal?.aborted)controller.abort();
    else options.signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,options.timeout??45000);
    const get=async(path)=>{const r=await fetch(base+path,{signal:controller.signal});if(!r.ok)throw Error('Missing CFD asset '+path);return r.arrayBuffer();};
    const optional=async(path)=>{try{return await get(path);}catch(e){console.warn('CFD companion unavailable',e);return null;}};
    try{
      const [bytes,motion,look,normals]=await Promise.all([
        get(stem+'.cfd.gz?v='+(isWedgeRecording(stem)?(stem==='aframe'?'cfd51':'wedge-v1'):'cfd49')),
        withMotion?optional(stem+'-motion.gz?v=cfd49'):null,
        (stem==='hollow'||isWedgeRecording(stem))?optional(stem+'-look.gz?v=cfd49'):null,
        isWedgeRecording(stem)?optional(stem+'-normals.gz?v=cfd52'):null
      ]);
      return {bytes,motion,look,normals,stem};
    }finally{clearTimeout(timer);controller.abort();options.signal?.removeEventListener('abort',abort);}
  }
  async function finishSwell(data,asset){
    data.recording=asset.stem;data.swell=isWedgeRecording(asset.stem)?'aframe':asset.stem;
    if(asset.motion){decodeMotion(await unpack(asset.motion),data);asset.motion=null;}
    if(asset.normals)try{decodeNormals(await unpack(asset.normals),data);asset.normals=null;}catch(e){console.warn('Normal calculation fallback',e);for(const f of data.frames)delete f.normals;}
    if(asset.look)try{decodeLook(await unpack(asset.look),data);asset.look=null;}
    catch(e){console.warn('Appearance decoding fallback',e);data.bakedFoam=false;data.lookScale=0;for(const f of data.frames){delete f.look;delete f.foamMap;delete f.impactMap;delete f.forwardMask;}}
    return data;
  }
  async function openSwell(asset){
    const data=await decodeBundleStream(asset.bytes);asset.bytes=null;return finishSwell(data,asset);
  }
  async function loadCompactStream(base,stem,options={}){
    const controller=new AbortController(),abort=()=>controller.abort();
    if(options.signal?.aborted)abort();else options.signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,options.timeout??45000);
    const get=async name=>{const r=await fetch(base+name,{signal:controller.signal});if(!r.ok){const error=new Error('Missing CFD asset '+name);if(name.includes('.cfd3.gz')&&r.status===404)error.code='CFD_COMPACT_MISSING';throw error;}return r;};
    let downloaded=0,expected=0,headerCount=0,unknownLength=false,lastReport=0;
    const progress=()=>{if(options.onProgress&&Date.now()-lastReport>=100){
      lastReport=Date.now();options.onProgress({downloaded,expected:headerCount>=4&&!unknownLength?expected:0});
    }};
    const track=r=>{
      if(!r.body||!options.onProgress||typeof TransformStream==='undefined')return r.body;
      const n=Number(r.headers.get('content-length'));headerCount++;
      if(n>0)expected+=n;else unknownLength=true;
      return r.body.pipeThrough(new TransformStream({transform(chunk,c){
        downloaded+=chunk.byteLength;progress();c.enqueue(chunk);
      }}));
    };
    const optional=async name=>{try{
      const r=await get(name);
      // These companions are gzip archives, not HTTP Content-Encoding.
      // Stream directly into the final decoded buffers: avoid retaining
      // all three compressed downloads or copying them into Blob objects.
      if(r.body&&typeof DecompressionStream!=='undefined')
        return await new Response(track(r).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      return await unpack(await r.arrayBuffer());
    }catch(e){console.warn('CFD companion unavailable',e);return null;}};
    try{
      // Decode the primary from the live response rather than keeping
      // a full compressed ArrayBuffer next to all decoded 3-D frames.
      const primary=(async()=>{const r=await get(stem+'.cfd3.gz?v=codec1');return r.body?decodeBundleReadable(track(r),true):decodeBundleStream(await r.arrayBuffer());})();
      // The five approved recordings have smaller, bit-exact companions.
      // Legacy recordings still use the original archives.
      const compact=['aframe-hi','aframe-hero','aframe-107','aframe-1035','aframe-sidewash'].includes(stem);
      const companion=(kind,version)=>compact
        ?optional(stem+'-'+kind+'-compact.gz?v=codec2').then(b=>b||optional(stem+'-'+kind+'.gz?v='+version))
        :optional(stem+'-'+kind+'.gz?v='+version);
      const [data,motion,look,normals]=await Promise.all([primary,companion('motion','cfd49'),companion('look','cfd49'),companion('normals','cfd52')]);
      if(options.required&&(!motion||!look||!normals))throw Error('Incomplete recorded wave');
      // Already uncompressed, attach directly without making another copy.
      return await finishSwell(data,{stem,motion,look,normals});
    }finally{clearTimeout(timer);abort();options.signal?.removeEventListener('abort',abort);}
  }
  async function load(base='wave-assets/cfd/',stem='bank',options={}){
    let data;
    if(options.compactStream&&isWedgeRecording(stem))try{data=await loadCompactStream(base,stem,options);}catch(e){if(e.code!=='CFD_COMPACT_MISSING')throw e;console.warn('Compact archive unavailable; using original exact recording');}
    if(!data){
      const asset=await fetchSwell(base,stem,S>1.3,options);
      if(options.required&&(!asset.motion||!asset.look||!asset.normals))throw Error('Incomplete recorded wave');
      data=await openSwell(asset);
    }
    if(options.required&&(!data.bakedFoam||data.frames.some(f=>!f.normals||!f.motionPrev||!f.motionNext)))throw Error('Incomplete decoded wave');
    return data;
  }
  function decodeVelocity(b){
    const d=new DataView(b),nx=d.getUint32(0,true),nz=d.getUint32(4,true),x=d.getFloat32(8,true),z=d.getFloat32(12,true),step=d.getFloat32(16,true);
    if(!nx||!nz||b.byteLength!==20+nx*nz*10)throw Error('Invalid CFD velocity');
    return {nx,nz,x,z,step,values:new Int16Array(b,20)};
  }
  function prepare(data){
    const [x0,x1,z0,z1]=data.bounds,[nx,nz]=data.supportGrid,dx=(x1-x0)/(nx-1),dz=(z1-z0)/(nz-1);
    data.dx=dx;data.dz=dz;
    let previousRows=null,previousTime=null;for(const f of data.frames){
      f.bounds=data.bounds;
      if(f.rows){previousRows=f.rows;previousTime=f.time;continue;}
      const long=data.bounds[3]>11;
      let tops=new Float32Array(nz).fill(-20),peakX=new Float32Array(nz),rows=[];
      // Track the true high surface around the measured principal peak.
      // No crest-relative shear or independent peak is applied to vertices.
      for(let i=0;i<f.n;i++){
        const x=f.p[i*3]*.001,y=f.p[i*3+1]*.001,z=f.p[i*3+2]*.001;
        const k=clamp(Math.round((z-z0)/dz),0,nz-1);
        // Keep tracking the same local physical crest when a second
        // lower/shoreward wave happens to become the global highest point.
        const centre=long&&previousRows?previousRows[k].peak:f.peak[0];
        if(!long&&Math.abs(x-centre)>4.4)continue;
        if(y>tops[k]){tops[k]=y;peakX[k]=x;}
      }
      for(let j=0;j<nz;j++){
        let top=tops[j],peak=peakX[j],start=-1,end=-1,best=0,bestI=0;
        if(top< -10){const k=j>0?j-1:Math.min(nz-1,j+1);top=tops[k];peak=peakX[k];}
        for(let i=1;i<nx-1;i++){
          const x=x0+i*dx,a=f.aperture[j*nx+i]*.001;
          if(data.wall&&z0+j*dz<data.wall.rawZ0+data.wall.slope*(x-data.wall.rawX0)+.15)continue;
          if(!long&&Math.abs(x-peak)>4.5)continue;
          if(a>best){best=a;bestI=i;}
          if(a>.85){if(start<0)start=i;end=i;}
        }
        // A single physically connected pocket, not the span between
        // unrelated bubbles or a distant opposing crest.
        if(data.trackIncident&&start>=0){
          start=end=bestI;
          while(start>1&&f.aperture[j*nx+start-1]>.85*1000)start--;
          while(end<nx-2&&f.aperture[j*nx+end+1]>.85*1000)end++;
        }
        const has=start>=0;
        if(long){
          // The largest actual air opening is the primary crest indicator.
          // Before overturning, track the steepest shore-facing descent of
          // the same connected surface, not another swell's global peak.
          let centreI=bestI;
          if(!has){
            const span=Math.round(1.15/dx);let score=-Infinity;
            for(let i=1;i<nx-span-1;i++){
              const x=x0+i*dx,h=f.support[j*nx+i]*.001,down=f.support[j*nx+i+span]*.001;
              if(x>5||x<(data.trackIncident?x0+dx:-8.9))continue;
              if(data.wall&&z0+j*dz<data.wall.rawZ0+data.wall.slope*(x+span*dx-data.wall.rawX0)+.15)continue;
              const prior=previousRows?.[j]?.peak??(data.trackIncident?peak:x);
              const q=data.trackIncident?h-down+.19*h-.17*Math.min(5,Math.abs(x-prior)):h-down+.07*h-.035*Math.min(3,Math.abs(x-prior));
              if(q>score){score=q;centreI=i;}
            }
          }
          const delta=Math.round(1.25/dx),lo=Math.max(0,centreI-delta),hi=Math.min(nx-1,centreI+delta);top=-20;
          for(let i=lo;i<=hi;i++){const h=(f.top||f.support)[j*nx+i]*.001;if(h>top){top=h;peak=x0+i*dx}}
          if(!has)peak=x0+centreI*dx;
        }
        const highX=has?x0+start*dx:peak+.22;
        let lower=has?f.support[j*nx+bestI]*.001:f.support[j*nx+clamp(Math.round((highX-x0)/dx),0,nx-1)]*.001;
        let roof=lower+best;
        const width=has?(end-start+1)*dx:0;
        rows.push({top,peak,highX,roof,lower,width,mid:has?x0+(start+end)*.5*dx:highX,ap:best,endX:has?x0+end*dx:highX});
      }
      // Two passes with measured-neighbour averaging for stable crest control.
      for(let pass=0;pass<2;pass++){
        const old=rows.map(x=>({...x}));
        for(let j=1;j<nz-1;j++)for(const k of ['highX','peak','top'])rows[j][k]=.25*old[j-1][k]+.5*old[j][k]+.25*old[j+1][k];
      }
      for(let j=0;j<nz;j++){
        const r=rows[j],old=previousRows?.[j];
        if(old){const stepRatio=(f.time-previousTime)/.0625;const recovering=long&&r.ap>.85&&old.ap<.85;const limit=recovering?Math.max(.42,Math.abs(r.highX-old.highX)*.4):.42;r.highX=clamp(r.highX,old.highX-limit*stepRatio,old.highX+.80*stepRatio);}
        r.maxAp=Math.max(old?.maxAp||0,r.ap);
        // Track where the actual hanging lip was, then its disappearance.
        r.impactX=r.ap>.45?r.endX:old?.impactX??r.endX;
        const collapsing=r.maxAp>.9?smooth(.4,1.25,r.maxAp)*(1-smooth(.22,.85,r.ap)):0;
        r.closure=Math.max(collapsing,(old?.closure||0)*Math.pow(.96,previousTime===null?1:(f.time-previousTime)/.0625));
      }
      f.rows=rows;previousRows=rows;previousTime=f.time;
    }
    return data;
  }
  function framePair(data,time){
    const t=time/TIME,frames=data.frames;let lo=0,hi=frames.length-1;
    while(hi-lo>1){const mid=(hi+lo)>>1;if(frames[mid].time<t)lo=mid;else hi=mid;}
    const a=frames[lo],b=frames[hi];return {a,b,k:clamp((t-a.time)/Math.max(1e-6,b.time-a.time))};
  }
  function frameAt(data,time){const {a,b,k}=framePair(data,time);return k<=.5?a:b;}
  function rowAt(data,f,z){let u=clamp((rawZ(z)-data.bounds[2])/data.dz,0,f.rows.length-1.00001),i=Math.floor(u),t=u-i,b=f.rows[i+1],a=f.rows[i],out={};for(const k in a)out[k]=mix(a[k],b[k],t);return out}
  function rowValue(data,f,z,key){
    const u=clamp((rawZ(z)-data.bounds[2])/data.dz,0,f.rows.length-1.00001),i=Math.floor(u);
    return mix(f.rows[i][key],f.rows[i+1][key],u-i);
  }
  function field(data,f,x,z,arr){
    const [x0,x1,z0,z1]=data.bounds,[nx,nz]=data.supportGrid;
    const q=clamp((rawX(x)-x0)/data.dx,0,nx-1.00001),v=clamp((rawZ(z)-z0)/data.dz,0,nz-1.00001),i=Math.floor(q),j=Math.floor(v),a=q-i,b=v-j,k=j*nx+i;
    return mix(mix(arr[k],arr[k+1],a),mix(arr[k+nx],arr[k+nx+1],a),b)*.001*S;
  }
  function contactExact(data,f,x,z,scratch=null){
    const X=rawX(x),Z=rawZ(z),[x0,x1,z0,z1]=data.bounds,cell=.32;
    if(X<=x0||X>=x1||Z<=z0||Z>=z1)return null;
    if(!f.contactBins){
      // Compact CSR cell lists instead of thousands of JS arrays per
      // frame. Retain the exact same triangles and query ordering.
      const nx=Math.ceil((x1-x0)/cell),nz=Math.ceil((z1-z0)/cell),p=f.p,ix=f.ix;
      const offsets=new Uint32Array(nx*nz+1),count=ix.length/3*4;
      // Bounds and write cursors are temporary. Reuse them across the
      // load-time warmup; only immutable offsets/refs belong to frames.
      let bounds=scratch?.bounds;
      if(!bounds||bounds.length<count){bounds=new Uint16Array(count);if(scratch)scratch.bounds=bounds;}
      const bx=x=>clamp(Math.floor((x*.001-x0)/cell),0,nx-1);
      const bz=z=>clamp(Math.floor((z*.001-z0)/cell),0,nz-1);
      for(let i=0,b=0;i<ix.length;i+=3,b+=4){
        const a=ix[i]*3,c=ix[i+1]*3,d=ix[i+2]*3;
        const k0=bx(Math.min(p[a],p[c],p[d])),k1=bx(Math.max(p[a],p[c],p[d]));
        const j0=bz(Math.min(p[a+2],p[c+2],p[d+2])),j1=bz(Math.max(p[a+2],p[c+2],p[d+2]));
        bounds[b]=k0;bounds[b+1]=k1;bounds[b+2]=j0;bounds[b+3]=j1;
        for(let j=j0;j<=j1;j++)for(let k=k0;k<=k1;k++)offsets[j*nx+k+1]++;
      }
      for(let j=1;j<offsets.length;j++)offsets[j]+=offsets[j-1];
      const stride=ix.length/3<=65536?3:1;
      const refs=stride===3?new Uint16Array(offsets.at(-1)):new Uint32Array(offsets.at(-1));
      let write=scratch?.write;
      if(!write||write.length!==offsets.length-1){write=new Uint32Array(offsets.length-1);if(scratch)scratch.write=write;}
      write.set(offsets.subarray(0,-1));
      for(let i=0,b=0;i<ix.length;i+=3,b+=4){
        for(let j=bounds[b+2];j<=bounds[b+3];j++)for(let k=bounds[b];k<=bounds[b+1];k++)refs[write[j*nx+k]++]=i/stride;
      }
      f.contactBins={nx,nz,offsets,refs,stride};
    }
    if(f.lastContact?.x===x&&f.lastContact?.z===z)return f.lastContact.value;
    const {nx,nz,offsets,refs,stride=1}=f.contactBins,p=f.p,ix=f.ix;
    const bin=clamp(Math.floor((Z-z0)/cell),0,nz-1)*nx+clamp(Math.floor((X-x0)/cell),0,nx-1);
    let lower=Infinity,upper=-Infinity,roof=-Infinity;
    for(let j=offsets[bin];j<offsets[bin+1];j++){
      const i=refs[j]*stride;
      const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3;
      const ax=p[a]*.001,az=p[a+2]*.001,abx=(p[b]-p[a])*.001,abz=(p[b+2]-p[a+2])*.001,acx=(p[c]-p[a])*.001,acz=(p[c+2]-p[a+2])*.001;
      const den=abx*acz-abz*acx;if(Math.abs(den)<1e-10)continue;
      const dx=X-ax,dz=Z-az,t=(dx*acz-dz*acx)/den,u=(abx*dz-abz*dx)/den;
      if(t<-.00001||u<-.00001||t+u>1.00001)continue;
      const h=(p[a+1]+t*(p[b+1]-p[a+1])+u*(p[c+1]-p[a+1]))*.001*S;
      if(den<0){lower=Math.min(lower,h);upper=Math.max(upper,h)}else roof=Math.max(roof,h);
    }
    const value=Number.isFinite(lower)?{lower,upper,aperture:Math.max(0,roof-lower)}:null;
    f.lastContact={x,z,value};return value;
  }
  function outside(data,x,z){return Math.max(0,data.bounds[0]-rawX(x),rawX(x)-data.bounds[1],data.bounds[2]-rawZ(z),rawZ(z)-data.bounds[3])*S}
  function velocity(f,x,z){
    if(!f.velocity)return {ux:0,uy:0,uz:0,pressure:0};
    const v=f.velocity,q=clamp((rawX(x)-v.x)/v.step,0,v.nx-1.00001),w=clamp((rawZ(z)-v.z)/v.step,0,v.nz-1.00001),i=Math.floor(q),j=Math.floor(w),a=q-i,b=w-j,k=(j*v.nx+i)*5;
    const s=n=>mix(mix(v.values[k+n],v.values[k+5+n],a),mix(v.values[k+v.nx*5+n],v.values[k+v.nx*5+5+n],a),b);
    const decay=1-smooth(0,2,outside({bounds:f.bounds||[-9,8,-5.6,10.5]},x,z));
    return {ux:s(1)*.001*TIME*decay,uy:s(2)*.001*TIME*decay,uz:s(3)*.001*TIME*decay,pressure:s(4)*10*S};
  }
  function foamAt(data,row,x,z){let q=rawX(x)-row.impactX;return row.closure*(smooth(-1.2,.0,q)*(1-smooth(3.0,6.0,q)))*.98*(1-smooth(0,4,outside(data,x,z)));}
  const rampGuide=typeof CFDRampGuide!=='undefined'?CFDRampGuide:typeof module!=='undefined'?require('./cfd-ramp-guide'):null;
  function recordingSignature(d){
    const s=JSON.stringify([d.bounds,d.spawn,d.wall,d.frames.map(f=>[f.frame,f.time,f.verts,f.tris,f.peak])]);
    let h=2166136261;
    for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
    return (h>>>0).toString(16);
  }
  class RecordedOcean{
    constructor(data,seed=0){this.data=data;this.seed=seed;this.time=0;this.acc=0;this.cfd=true;this.waveScale=S/1.30;this.spot={...Surf.spots.wedge,length:data.frames.at(-1).time*TIME};this.terminalWall=true;this.frame=data.frames[0];const guide=data.rampGuide??rampGuide;this.rampGuide=data.trackIncident&&guide&&recordingSignature(data)===guide.signature?guide.points:null;
      // The optional early-held route is an independently validated
      // line on the same recorded surface. Its fingerprint includes
      // the actual entry used to measure it, not a generated trajectory.
      const early=data.bufferedRampGuide;
      this.bufferedRampGuide=data.trackIncident&&early?.spawn&&recordingSignature({...data,spawn:early.spawn})===early.signature?early.points:null;
    }
    rampGuideAt(time=this.time){return this.guideAtPoints(this.rampGuide,time)}
    bufferedRampGuideAt(time=this.time){return this.guideAtPoints(this.bufferedRampGuide,time)}
    guideAtPoints(points,time=this.time){
      const t=time/TIME;
      if(this.disableRampGuide||!points||t<points[0][0]||t>points.at(-1)[0])return null;
      let lo=0,hi=points.length-1;
      while(hi-lo>1){const mid=(lo+hi)>>1;if(points[mid][0]<t)lo=mid;else hi=mid;}
      const a=points[lo],b=points[hi],k=clamp((t-a[0])/Math.max(.00001,b[0]-a[0]));
      return [time,worldX(mix(a[1],b[1],k)),worldZ(mix(a[2],b[2],k)),
        mix(a[3],b[3],k)*S/TIME,mix(a[4],b[4],k)*S/TIME];
    }
    advance(dt){this.time+=dt;this.frame=frameAt(this.data,this.time)}
    lowerAt(x,z,time=this.time){
      const d=outside(this.data,x,z),{a,b,k}=framePair(this.data,time),f=k<=.5?a:b;
      const nearest=contactExact(this.data,f,x,z),decay=1-smooth(0,4,d);
      const exact=(nearest?.lower??field(this.data,f,x,z,f.support))*decay;
      if(!this.data.trackIncident||d>.01||k<1e-6||k>1-1e-6)return exact;
      const qa=contactExact(this.data,a,x,z),qb=contactExact(this.data,b,x,z);
      if(!qa||!qb)return exact;
      // Interpolate the same physical lower interface between recorded
      // 16 Hz samples. Nearest-frame contact was jumping almost a metre
      // while the continuous, unbroken face passed beneath the board.
      // Never blend a low riding skin onto a newly collapsed upper lip.
      const single=qa.upper-qa.lower<.40&&qb.upper-qb.lower<.40;
      const hollow=qa.aperture>.40&&qb.aperture>.40;
      const continuous=single||hollow||Math.abs(qa.lower-qb.lower)<.45;
      return continuous?mix(qa.lower,qb.lower,k)*decay:exact;
    }
    height(x,z){return this.lowerAt(x,z,this.time)}
    heightUnderVolume(x,z){return this.height(x,z)}
    heightAt(x,z,t=0){return this.lowerAt(x,z,this.time+t)}
    cameraAirAt(x,y,z,t=0){
      if(this.data.wall&&this.hitsBreakwall(x,z)&&y<3.0)return false;
      const f=frameAt(this.data,this.time+t),q=contactExact(this.data,f,x,z);
      if(!q)return y>this.height(x,z)+.1;
      return y>q.upper+.16||(q.aperture>.44&&y>q.lower+.16&&y<q.lower+q.aperture-.16);
    }
    airHeight(x,z){return contactExact(this.data,this.frame,x,z)?.upper??(this.frame.top?field(this.data,this.frame,x,z,this.frame.top)*(1-smooth(0,4,outside(this.data,x,z))):this.height(x,z)+this.aperture(x,z))}
    hitsBreakwall(x,z){
      const wall=this.data.wall;
      if(wall){const line=wall.rawZ0+wall.slope*(rawX(x)-wall.rawX0);return rawZ(z)<Math.max(-5.85,line+.10);}
      return rawZ(z)<-5.85&&rawX(x)>Math.min(-10.8,this.data.bounds[0]-.3)&&x<15;
    }
    shoreLimit(){return this.data.rampControl?.wideLanding?worldX(this.data.bounds[1])+.55:15;}
    finished(x,z){return this.time>(this.data.frames.at(-1).time*TIME+.06)||rawZ(z)>this.data.bounds[3]+.25||rawX(x)>this.data.bounds[1]+.25;}
    aperture(x,z){return this.apertureAt(x,z,0)}
    apertureAt(x,z,t=0){
      if(outside(this.data,x,z)>.01)return 0;
      const f=t===0?this.frame:frameAt(this.data,this.time+t);
      return contactExact(this.data,f,x,z)?.aperture??field(this.data,f,x,z,f.aperture);
    }
    row(z){return rowAt(this.data,this.frame,z)}
    controlRidge(z,time=this.time){
      const {a,b,k}=framePair(this.data,time);
      return worldX(mix(rowValue(this.data,a,z,"highX"),rowValue(this.data,b,z,"highX"),k))-1.0;
    }
    guideRidge(z,time=this.time){
      // Average a board-length neighbourhood of the *recorded* crest
      // in space and time. This guides trim, not geometric collision.
      let sum=0;
      for(const [u,w] of [[-.85,.25],[0,.5],[.85,.25]])
        for(const [t,v] of [[-.12,.25],[0,.5],[.12,.25]])
          sum+=this.controlRidge(z+u,time+t)*w*v;
      return sum;
    }
    guideRate(z,vz){
      const t=.15;
      return clamp((this.guideRidge(z+vz*t,this.time+t)-this.guideRidge(z-vz*t,this.time-t))/(2*t),-8,10);
    }
    ridge(z){return worldX(this.row(z).highX)-1.0}
    rideHeight(x,z){
      // The recorded mesh is exact at each saved instant. Between those
      // instants interpolate the contacted lower skin, not the roof.
      // Never smooth across a plunging lip/topology change or far outside
      // the drawn water: the board remains within its physical footprint.
      const exact=this.height(x,z),{a,b,k}=framePair(this.data,this.time);
      if(this.data.trackIncident)return exact;
      const ca=contactExact(this.data,a,x,z),cb=contactExact(this.data,b,x,z);
      if(!ca||!cb||Math.abs(ca.lower-cb.lower)>.65)return exact;
      return clamp(mix(ca.lower,cb.lower,k),exact-.14,exact+.14);
    }
    liquidContact(z){return 1.0}
    crestRate(z,vz,intent=1){
      // Keep the measured crest-relative line, blend its velocity over
      // adjacent saved instants to avoid reacting to a single row switch.
      const curr=this.frame.frame,ii=this.data.frames.indexOf(this.frame),lo=this.data.frames[Math.max(0,ii-1)],hi=this.data.frames[Math.min(this.data.frames.length-1,ii+1)],dt=(hi.time-lo.time)*TIME;
      const speed0=dt>0?(rowAt(this.data,hi,z).highX-rowAt(this.data,lo,z).highX)*S/dt:0;
      const dz0=(this.ridge(z+.4)-this.ridge(z-.4))/.8;
      const h=.11,t0=Math.max(0,this.time-h),t1=Math.min(this.data.frames.at(-1).time*TIME,this.time+h);
      const speed=(this.controlRidge(z,t1)-this.controlRidge(z,t0))/Math.max(.02,t1-t0);
      const dz=(this.controlRidge(z+.55)-this.controlRidge(z-.55))/1.10;
      const blend=.65-.55*clamp(intent/.65);
      return clamp(mix(speed0+dz0*vz,speed+dz*vz,blend),-10*Math.sqrt(this.waveScale),11.5*Math.sqrt(this.waveScale));
    }
    terminalFoam(x,z){
      return foamAt(this.data,this.row(z),x,z);
    }
    lip(z){
      const row=this.row(z),x=this.ridge(z),h=row.top*S,base=this.height(x+1,z),gap=row.ap*S;
      const b=clamp(Math.max(smooth(.25,1.2,gap),smooth(.3,1.9,h-base)*.8));
      const endFoam=row.closure,reach=Math.max(1.5,worldX(row.endX)-x);
      const flow=velocity(this.frame,x+1,z),wedge=smooth(.05,1.3,Math.max(0,flow.uz))*b;
      return {x,h,b,reach,wedge,closeout:row.closure,endFoam,contact:1,fall:reach};
    }
    sample(x,z){
      const y=this.height(x,z),left=Math.min(x,Math.max(x-.25,this.ridge(z)+1)),zp=z+.25,zm=z-.25;
      // The tracked crest guides the board but is not a coordinate
      // transform for the physical gradient. Taking a z derivative
      // at two different x coordinates turned diagonal geometry into
      // a fictitious downline ramp. Use the actual local lower surface.
      const tracked=this.data.trackIncident;
      const sx=clamp(tracked?(this.height(x+.25,z)-this.height(x-.25,z))/.5:(this.height(x+.25,z)-this.height(left,z))/Math.max(.25,x+.25-left),-3,3);
      const sz=clamp(tracked?(this.height(x,zp)-this.height(x,zm))/.5:(this.height(Math.max(x,this.ridge(zp)+1),zp)-this.height(Math.max(x,this.ridge(zm)+1),zm))/.5,-3,3);
      const v=velocity(this.frame,x,z);const rebound=Math.max(0,v.uz)*.30;
      return {y,sx,sz,st:clamp(v.uy-v.ux*sx-v.uz*sz,-10,12),ux:v.ux,uz:v.uz,sideUx:v.ux,sideUz:v.uz,rebound,white:this.terminalFoam(x,z),pressure:v.pressure};
    }
    sidewashAt(x,z,vx,vz){
      // Only the genuinely forward component of measured water-side
      // transport helps the rail. Interpolate adjacent frames; a
      // shore-normal/backwash pulse never receives a downline force.
      const {a,b,k}=framePair(this.data,this.time);
      let total=0;
      for(const [xx,zz,w] of [[x,z,.65],[x+vx*.11,z+Math.max(0,vz)*.11,.35]]){
        const va=velocity(a,xx,zz),vb=velocity(b,xx,zz);
        const ux=mix(va.ux,vb.ux,k),uz=mix(va.uz,vb.uz,k);
        total+=w*Math.max(0,uz)*smooth(.12,.91,uz/(Math.abs(ux)+.30));
      }
      return total;
    }
    launchRamp(x,z){const w=this.sample(x,z),off=x-this.ridge(z);const slope=Math.max(0,-w.sx);
      const clear=this.aperture(x,z),side=clear<.30?clamp(slope*.9,0,2):0;
      return {height:side,side,end:this.terminalFoam(x,z)>.4?side:0,energy:clamp(slope*.6),peak:off};}
    roofAhead(x,z,vx,vz){for(const t of [0,.09,.18,.27]){const frame=frameAt(this.data,this.time+t),zz=z+Math.max(0,vz)*t,xx=x+vx*t-.8*t;const a=contactExact(this.data,frame,xx,zz)?.aperture??field(this.data,frame,xx,zz,frame.aperture);if(a>.65)return true;}return false;}
    clearRelease(x,y,z,vx,vy,vz,speed=vz){
      // Integrate the same 90 Hz trajectory as the rider. A sparse
      // constant-vz ray could miss a short-lived water contact on a
      // diagonal peak. Use the real upper skin and a board-wide sweep.
      const dt=1/90,start=this.time;
      if(start+.42>=this.data.frames.at(-1).time*TIME)return false;
      for(let i=1;i<=32;i++){
        const t=i*dt,f=frameAt(this.data,start+t);
        vx-=vx*.43*dt;vz+=(speed-vz)*1.8*dt;
        x+=vx*dt;z+=vz*dt;y+=vy*dt-4.905*dt*dt;vy-=9.81*dt;
        if(this.hitsBreakwall(x,z)||outside(this.data,x,z)>.03)return false;
        const margin=.005+.065*smooth(.035,.13,t);
        for(const [dx,dz] of i<6?[[0,0]]:[[0,0],[.12,0],[-.12,0],[0,.18],[0,-.18]]){
          const q=contactExact(this.data,f,x+dx,z+dz);
          const top=q?.upper??field(this.data,f,x+dx,z+dz,f.top)*(1-smooth(0,4,outside(this.data,x+dx,z+dz)));
          if(y<top+margin)return false;
        }
      }
      return true;
    }
    preferredLine(z){const row=this.row(z);return row.ap>.8?clamp(worldX(row.mid)-this.ridge(z),1.05,5.2*this.waveScale):2.15*this.waveScale;}
    // A measured body-sized forward air passage differs from a sealed
    // or impossibly small trapped air pocket. The actual mesh remains
    // authoritative for contact; this supplies contextual exit cues.
    forwardOpenAt(x,z,t=0){
      const f=frameAt(this.data,this.time+t);
      if(!f.forwardMask)return true;
      return field(this.data,f,x,z,f.forwardMask)>.255*S*.5;
    }
    tubeAt(x,z,y){
      const gap=this.aperture(x,z);
      if(gap<=.65)return false;
      if(y==null)return true;
      const lower=this.height(x,z);
      return y>=lower-.30&&y<lower+gap-.35;
    }
  }
  function bindRide(r,data=source,options={}){
    if(!data||r.sea.cfd)return r;const sea=new RecordedOcean(data,r.seed);
    r.sea=sea;r.spot=sea.spot;
    const big=S>1.3,long=data.bounds[3]>11,peak=data.swell==='peak',reef=data.swell==='reef',hollow=data.swell==='hollow',aframe=data.swell==='aframe',spawn=data.spawn||{};
    sea.advance((options.t??spawn.t??(aframe?.25:hollow?.35:reef?.05:peak?.30:long?.15:big?.66:.70))*TIME);r.z=worldZ(options.z??spawn.z??(aframe?-3:hollow?1:reef?-3:peak?-1:long?2:big?-1.5:-1.0));
    r.x=sea.ridge(r.z)+(r.fullRide?(options.off??spawn.off??(aframe?10:hollow?6:reef||peak?7:long?6:big?6.5:6.4)):2.7);r.lineTarget=r.x-sea.ridge(r.z);r.y=sea.height(r.x,r.z);
    if(r.fullRide){r.speed=2.4;r.vz=2.0;r.vx=1.0;}
    return r;
  }
  function activate(data){source=data?prepare(data):null}
  return {makeRotation,isWedgeRecording,load,fetchSwell,openSwell,prepare,decode,decodeBundle,decodeBundleStream,decodeBundleReadable,decodeMotion,decodeLook,decodeNormals,warmContacts,decodeVelocity,activate,bindRide,RecordedOcean,frameAt,contactExact,worldX,worldZ,rawX,rawZ,configureScale,get scale(){return S},get timeScale(){return TIME},field,fieldRow:rowAt,foamAt,outside,velocity,triangleBins(data,f){if(!f.contactBins)contactExact(data,f,worldX((data.bounds[0]+data.bounds[1])*.5),worldZ((data.bounds[2]+data.bounds[3])*.5));return f.contactBins;},source:()=>source};
})();
if(typeof module==='object')module.exports=CFDWave;
