// Rendering and camera queries of the actual recorded CFD surface.
// A perimeter extension continues the open tank boundary into flat water.
// The breaking crest is never deformed or augmented by another mesh.
function buildCFDWater(scene,mobile,data,shader){
 // Brighter water for the sunlit, painterly coast (only this mode).
 shader.fragmentShader=shader.fragmentShader.replace('gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(2.2)),1.);','gl_FragColor=vec4(pow(max(color,vec3(0.)),vec3(1.55)),1.);');
 const mesh=new THREE.Mesh(new THREE.BufferGeometry(),shader);mesh.frustumCulled=false;scene.add(mesh);
 const mat=shader.clone();mat.uniforms=shader.uniforms;
 const edgeMesh=new THREE.Mesh(new THREE.BufferGeometry(),mat);edgeMesh.frustumCulled=false;scene.add(edgeMesh);
 let sea=null,active=null,bins=[],positions=null,indices=null,stamp=0,marked=null,flowTexture=null;
 const bounds=data.bounds.map((x,i)=>i<2?CFDWave.worldX(x):CFDWave.worldZ(x));
 const [x0,x1,z0,z1]=bounds,BS=.65,nx=Math.ceil((x1-x0)/BS),nz=Math.ceil((z1-z0)/BS);
 const ray=new THREE.Ray(),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),P=new THREE.Vector3();
 const clamp=Surf.clamp;
 function lookup(x,z){return clamp(Math.floor((z-z0)/BS),0,nz-1)*nx+clamp(Math.floor((x-x0)/BS),0,nx-1)}
 function geometry(pos,ix,foams,flows,inside,ground){
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
   g.setAttribute('surf',new THREE.BufferAttribute(foams,2));g.setAttribute('flowUV',new THREE.BufferAttribute(flows,2));
   g.setAttribute('inner',new THREE.BufferAttribute(inside,1));g.setAttribute('ground',new THREE.BufferAttribute(ground,1));
   g.setAttribute('crestQ',new THREE.BufferAttribute(new Float32Array(pos.length/3),1));g.setIndex(new THREE.BufferAttribute(ix,1));g.computeVertexNormals();
   return g;
 }
 function setFrame(f){
  if(active===f)return;active=f;
  if(f.velocity){
    const v=f.velocity,N=v.nx*v.nz,buf=new Uint8Array(N*4);
    for(let i=0;i<N;i++){
      const ix=i%v.nx,jz=Math.floor(i/v.nx),x=CFDWave.worldX(v.x+ix*v.step),z=CFDWave.worldZ(v.z+jz*v.step);
      const q=i*4,k=i*5;
      buf[q]=Math.round(255*clamp(.5+v.values[k+1]*.001*CFDWave.timeScale/12));
      buf[q+1]=Math.round(255*clamp(.5+v.values[k+3]*.001*CFDWave.timeScale/12));
      buf[q+2]=Math.round(255*clamp(Math.max(0,v.values[k+3])*.001/3));
      buf[q+3]=Math.round(255*clamp(sea.terminalFoam(x,z)));
    }
    if(flowTexture)flowTexture.dispose();flowTexture=new THREE.DataTexture(buf,v.nx,v.nz,THREE.RGBAFormat);
    flowTexture.magFilter=flowTexture.minFilter=THREE.LinearFilter;flowTexture.wrapS=flowTexture.wrapT=THREE.ClampToEdgeWrapping;flowTexture.needsUpdate=true;
    shader.uniforms.flowMap.value=flowTexture;shader.uniforms.flowBounds.value.set(CFDWave.worldX(v.x),CFDWave.worldZ(v.z),1/(v.step*CFDWave.scale*v.nx),1/(v.step*CFDWave.scale*v.nz));
    shader.uniforms.flowTexel.value.set(.5/v.nx,.5/v.nz);
  }
  const n=f.n,pos=new Float32Array(n*3),ix=new Uint32Array(f.ix.length);
  const foam=new Float32Array(n*2),flow=new Float32Array(n*2),inside=new Float32Array(n),ground=new Float32Array(n);
  const edges=[];
  // Analytic scalar styling from the actual mesh and recorded collapse;
  // the water silhouette and the board height remain entirely CFD.
  const previous=data.frames[Math.max(0,data.frames.indexOf(f)-2)];
  for(let i=0;i<n;i++){
    const x=CFDWave.worldX(f.p[i*3]*.001),y=f.p[i*3+1]*.001*CFDWave.scale,z=CFDWave.worldZ(f.p[i*3+2]*.001),base=CFDWave.field(data,f,x,z,f.support);
    pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=-z;
    const ap=CFDWave.field(data,f,x,z,f.aperture),old=CFDWave.field(data,previous,x,z,previous.aperture),dy=Math.max(0,y-base),impact=clamp((old-ap)*2.1)*clamp(old/.9);
    const collapse=sea.terminalFoam(x,z),crest=clamp(dy/.6),near=clamp(1-Math.abs(y-base)/.55);
    const v=CFDWave.velocity(f,x,z);
    const thin=f.aeration?f.aeration[i]/255:0;
    foam[i*2]=Math.min(1.9,.72*impact*near+.45*crest*clamp(Math.abs(v.uy)/2)+.9*collapse*near+thin*crest*.78);
    foam[i*2+1]=crest;inside[i]=crest*clamp(ap/.8);ground[i]=1-crest;
    flow[i*2]=x+.45*dy;flow[i*2+1]=z;
    if(i%31===0&&foam[i*2]>.25)edges.push([x,y,-z,foam[i*2],dy]);
  }
  // Whitewater is emitted where a recorded air cavity is closing,
  // not at a permanent cosmetic strip in the flats.
  for(let z=z0+.3;z<z1-.3;z+=.38){
    const row=sea.row(z),j=clamp(Math.round((CFDWave.rawZ(z)-data.bounds[2])/data.dz),0,previous.rows.length-1);
    const old=previous.rows[j],collapse=Math.max(0,old.ap-row.ap),power=clamp(collapse*.95);
    if(power>.08&&old.ap>.6){
      const x=CFDWave.worldX(row.impactX),y=sea.height(x,z);
      for(const dx of [0,.34,.8])edges.push([x+dx,y+.08,-z,power*(1-.35*dx),2.4]);
    }
  }
  // Resolved disconnected droplets from the actual VOF water phase.
  // GPU spray receives these real locations; no separate wave geometry.
  if(f.droplets)for(let i=0;i<f.droplets.length;i+=4){
    const x=CFDWave.worldX(f.droplets[i]*.001),y=f.droplets[i+1]*.001*CFDWave.scale,z=CFDWave.worldZ(f.droplets[i+2]*.001);
    edges.push([x,y,-z,clamp(f.droplets[i+3]*.004,.2,1.5),2.4]);
  }
  // Coordinate reflection z -> -z reverses winding.
  for(let i=0;i<ix.length;i+=3){ix[i]=f.ix[i];ix[i+1]=f.ix[i+2];ix[i+2]=f.ix[i+1];}
  mesh.geometry.dispose();mesh.geometry=geometry(pos,ix,foam,flow,inside,ground);
  positions=pos;indices=ix;marked=new Uint32Array(ix.length/3);
  bins=Array.from({length:nx*nz},()=>[]);
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3;
    const loX=Math.min(pos[a],pos[b],pos[c]),hiX=Math.max(pos[a],pos[b],pos[c]),loZ=-Math.max(pos[a+2],pos[b+2],pos[c+2]),hiZ=-Math.min(pos[a+2],pos[b+2],pos[c+2]);
    for(let j=clamp(Math.floor((loZ-z0)/BS),0,nz-1);j<=clamp(Math.floor((hiZ-z0)/BS),0,nz-1);j++)
      for(let k=clamp(Math.floor((loX-x0)/BS),0,nx-1);k<=clamp(Math.floor((hiX-x0)/BS),0,nx-1);k++)bins[j*nx+k].push(i);
  }
  // The far-field sea is one stitched grid with a hole for the CFD
  // surface. Match the measured open-boundary heights and overlap a few
  // centimetres beneath its perimeter to prevent empty pixels.
  const p=[],q=[],f2=[],f3=[],i2=[],g2=[],rows=[[],[],[],[]];
  for(let i=0;i<n;i++){
    const x=pos[i*3],y=pos[i*3+1],z=-pos[i*3+2];
    if(Math.abs(x-x0)<.065)rows[0].push([z,y]);
    if(Math.abs(x-x1)<.065)rows[1].push([z,y]);
    if(Math.abs(z-z0)<.065)rows[2].push([x,y]);
    if(Math.abs(z-z1)<.065)rows[3].push([x,y]);
  }
  for(const row of rows)row.sort((a,b)=>a[0]-b[0]);
  function edgeHeight(row,t){if(!row.length)return 0;let lo=0,hi=row.length-1;
    while(hi-lo>1){let k=(lo+hi)>>1;if(row[k][0]<t)lo=k;else hi=k}
    const a=row[lo],b=row[hi],f=clamp((t-a[0])/Math.max(.000001,b[0]-a[0]));return a[1]+(b[1]-a[1])*f}
  const seq=(a,b,h)=>Array.from({length:h},(_,i)=>a+(b-a)*i/(h-1));
  const xx=[-140,-70,-35,x0-10,x0-5,x0-4,x0-3,x0-2,x0-1,x0-.5,x0-.16,...seq(x0+.06,x1-.06,mobile?90:135),x1+.16,x1+.5,x1+1,x1+2,x1+3,x1+4,15].filter((x,i,a)=>i===0||x>a[i-1]);
  const zz=[-100,-50,z0-10,z0-5,z0-4,z0-3,z0-2,z0-1,z0-.5,z0-.16,...seq(z0+.06,z1-.06,mobile?86:130),z1+.16,z1+.5,z1+1,z1+2,z1+3,z1+4,z1+10,z1+30,230];
  const sx=xx.length,sz=zz.length,map=new Int32Array(sx*sz).fill(-1);
  const used=new Uint8Array(sx*sz);for(let j=0;j<sz-1;j++)for(let i=0;i<sx-1;i++){if(xx[i]>=x0+.05&&xx[i+1]<=x1-.05&&zz[j]>=z0+.05&&zz[j+1]<=z1-.05)continue;const k=j*sx+i;for(let n of [k,k+1,k+sx,k+sx+1])used[n]=1;}
  for(let j=0;j<sz;j++)for(let i=0;i<sx;i++){if(!used[j*sx+i])continue;const x=xx[i],z=zz[j];map[j*sx+i]=p.length/3;
    const dx=Math.max(0,x0-x,x-x1),dz=Math.max(0,z0-z,z-z1),d=Math.max(dx,dz);
    const sideX=x<x0?0:1,sideZ=z<z0?2:3;
    let edge=sea.height(x,z);
    if(d>0){const w=dx+dz;edge=(edgeHeight(rows[sideX],z)*dx+edgeHeight(rows[sideZ],x)*dz)/Math.max(.00001,w);const t=clamp(d/4);edge*=1-t*t*(3-2*t);}
    p.push(x,edge-.018,-z);f2.push(0,0);f3.push(x,z);i2.push(0);g2.push(1);
  }
  for(let j=0;j<sz-1;j++)for(let i=0;i<sx-1;i++){
    if(xx[i]>=x0+.05&&xx[i+1]<=x1-.05&&zz[j]>=z0+.05&&zz[j+1]<=z1-.05)continue;
    const k=j*sx+i,a=map[k],b=map[k+1],c=map[k+sx],d=map[k+sx+1];q.push(a,b,c,c,b,d)
  }
  edgeMesh.geometry.dispose();edgeMesh.geometry=geometry(Float32Array.from(p),Uint32Array.from(q),Float32Array.from(f2),Float32Array.from(f3),Float32Array.from(i2),Float32Array.from(g2));
  active.sprayEdges=edges;
 }
 function covers(x,z){return x>=x0&&x<=x1&&z>=z0&&z<=z1}
 function hit(from,to,allHits,endMargin=.055){
  if(!positions)return false;const dir=to.clone().sub(from),len=dir.length();if(len<.01)return false;
  ray.origin.copy(from);ray.direction.copy(dir).normalize();const p=positions,ix=indices;
  const minX=Math.min(from.x,to.x)-.02,maxX=Math.max(from.x,to.x)+.02,minY=Math.min(from.y,to.y)-.02,maxY=Math.max(from.y,to.y)+.02,minZ=Math.min(from.z,to.z)-.02,maxZ=Math.max(from.z,to.z)+.02;
  if(maxX<x0||minX>x1||-minZ<z0||-maxZ>z1)return false;
  stamp++;if(stamp>0xfffffffe){marked.fill(0);stamp=1}
  const n=Math.max(1,Math.ceil(Math.hypot(dir.x,dir.z)/.37));
  for(let s=0;s<=n;s++){
    const t=s/n,x=from.x+dir.x*t,z=-(from.z+dir.z*t);
    if(x<x0-BS||x>x1+BS||z<z0-BS||z>z1+BS)continue;
    const i=lookup(x,z);
    for(const offset of [-nx-1,-nx,-nx+1,-1,0,1,nx-1,nx,nx+1]){
      const list=bins[i+offset];if(!list)continue;
      for(const j of list){const id=j/3;if(marked[id]===stamp)continue;marked[id]=stamp;
       const a=ix[j]*3,b=ix[j+1]*3,c=ix[j+2]*3;
       if(Math.max(p[a],p[b],p[c])<minX||Math.min(p[a],p[b],p[c])>maxX||
          Math.max(p[a+1],p[b+1],p[c+1])<minY||Math.min(p[a+1],p[b+1],p[c+1])>maxY||
          Math.max(p[a+2],p[b+2],p[c+2])<minZ||Math.min(p[a+2],p[b+2],p[c+2])>maxZ)continue;
       A.set(p[a],p[a+1],p[a+2]);B.set(p[b],p[b+1],p[b+2]);C.set(p[c],p[c+1],p[c+2]);
       if(ray.intersectTriangle(A,B,C,false,P)&&from.distanceTo(P)<len-endMargin){if(!allHits)return true;allHits.push(P.y)}
      }
    }
  }return false;
 }
 const update=(r,time)=>{
  sea=r.sea;setFrame(sea.frame);shader.uniforms.time.value=time;shader.uniforms.rider.value.set(r.x,r.y,-r.z);shader.uniforms.travel.value=r.vx/Math.max(4,r.speed);
  const local=sea.sample(r.x,r.z);shader.uniforms.wakeSlope.value=clamp((local.sx*r.vx+local.sz*r.vz)/Math.max(4,Math.abs(r.vz)),-1.6,1.6);shader.uniforms.wake.value=r.air||r.crash?0:r.phase==='paddle'?.16:1;
  return sea.finished(r.x,r.z)?[]:active.sprayEdges||[];
 };
 update.rayBlocked=(from,to,allHits,endMargin)=>hit(from,to,allHits,endMargin);
 update.pointAir=p=>{
   if(!covers(p.x,-p.z))return !sea||p.y>sea.height(p.x,-p.z);
   const ys=[];hit(p,p.clone().add(new THREE.Vector3(0,25,0)),ys,.008);ys.sort((a,b)=>a-b);let n=0,last=-Infinity;for(let y of ys)if(y-last>.014){n++;last=y}return n%2===0;
 };
 update.dry=p=>[-.12,0,.12].every(x=>update.pointAir(p.clone().add(new THREE.Vector3(x,-.14,0))));
 update.shelfAt=z=>{const row=sea.row(z);return {front:CFDWave.worldX(row.endX),top:row.top*CFDWave.scale,alpha:clamp(row.ap)}};
 update.pocketAt=z=>{const row=sea.row(z);return {x:CFDWave.worldX(row.mid),floor:row.lower*CFDWave.scale,roof:row.roof*CFDWave.scale,width:row.width*CFDWave.scale,alpha:clamp(row.ap)}};
 update.keepVisible=()=>{};
 update.mesh=mesh;
 return update;
}
