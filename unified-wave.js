// One complete FLIP-derived liquid isosurface around the breaking crest.
// Unlike VolumeWave, this includes the planing floor in the same mesh
// and replaces (does not overlay) the corresponding live water cells.
const UnifiedWave=(()=>{
 const s=(a,b,x)=>{const t=Surf.clamp((x-a)/(b-a));return t*t*(3-2*t)};
 const Q0=-4.14,Q1=9.06,Z0=-6.30,Z1=9.76,NQ=61,NZ=74;
 let cached=null,selected=null;const states=new WeakMap();
 const frameIds=[0,2,4,6,7,8,9,10,12,16,24];
 function decode(b){
   const h=new DataView(b),n=h.getUint32(0,true),m=h.getUint32(4,true);
   if(!n||m%3||8+n*6+m*2!==b.byteLength)throw Error('Invalid complete liquid mesh');
   return {p:new Int16Array(b,8,n*3),ix:new Uint16Array(b,8+n*6,m),n};
 }
 async function load(){
   if(cached)return cached;
   cached={kind:'union',frames:await Promise.all(frameIds.map(async i=>{
     const r=await fetch('wave-assets/union-'+String(i).padStart(2,'0')+'.bin');if(!r.ok)throw Error('Missing complete liquid frame');const mesh=decode(await r.arrayBuffer());const f=await fetch('wave-assets/floor-'+String(i).padStart(2,'0')+'.bin');if(!f.ok)throw Error('Missing simulated contact field');mesh.floor=new Int16Array(await f.arrayBuffer());const support=await fetch('wave-assets/support-'+String(i).padStart(2,'0')+'.bin');if(!support.ok)throw Error('Missing actual liquid contact map');mesh.support=new Int16Array(await support.arrayBuffer());return mesh;
   }))};return cached;
 }
 function lerp(a,b,t){return a+(b-a)*t;}
 function bakedFloor(data,frame,q,z){
   const u=Surf.clamp((q-Q0)/(Q1-Q0)*(NQ-1),0,NQ-1.00001),v=Surf.clamp((z-Z0)/(Z1-Z0)*(NZ-1),0,NZ-1.00001);
   const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*NQ+i,f=data[frame].floor;
   return lerp(lerp(f[k],f[k+1],a),lerp(f[k+NQ],f[k+NQ+1],a),b)/1000;
 }
 function supportHeight(data,frame,q,z){
   const f=data[frame].support;if(!f)return 0;
   const nx=121,nz=147,u=Surf.clamp((q-Q0)/(Q1-Q0)*(nx-1),0,nx-1.00001),v=Surf.clamp((z-Z0)/(Z1-Z0)*(nz-1),0,nz-1.00001),i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*nx+i;
   return lerp(lerp(f[k],f[k+1],a),lerp(f[k+nx],f[k+nx+1],a),b)/1000;
 }
 function liquidStrength(sea,z){
   const c=sea.ridge(z),l=sea.lip(z,true);
   return {c,h:l.h,a:s(-16,-9,c)*(1-s(4,11,c))*s(.20,.57,l.b)*s(.75,1.5,l.h)*(1-sea.terminalFoam(c+3.2,z)*.92)};
 }
 function phase(sea,data){
   const old=states.get(sea);if(old&&old.time===sea.time&&old.acc===sea.acc&&old.data===data)return old;
   const guess=sea.time*9.36+3,terminal=sea.spot.length-2.1;let best=Infinity,origin=guess;
   for(let z=guess-17;z<=guess+17;z+=.35){const d=Math.abs(sea.ridge(z)+8.1);if(d<best){best=d;origin=z;}}
   const slope=(sea.ridge(origin+.35)-sea.ridge(origin-.35))/.70;
   if(Math.abs(slope)>.15)origin+=Surf.clamp(-(sea.ridge(origin)+8.1)/slope,-.35,.35);
   const age=Surf.clamp((sea.time-(terminal-.85))*.85,0,1);
   // During paddle-in the unbroken simulated swell advances through
   // its recorded overturning frames. Hold the open state as the
   // peeling crest translates, then advance through the real collapse.
   const early=sea.time<.72?0:sea.time<.94?1:sea.time<1.16?2:sea.time<1.38?3:4;
   const frame=age>0?Math.min(data.length-1,4+Math.floor(age*(data.length-5))):early;
   const a={data,time:sea.time,acc:sea.acc,origin,age,frame,width:1.06+(sea.spot.width-3.26)*.09,zScale:1.10,cache:new Map()};states.set(sea,a);return a;
 }
 // The pressure-projected liquid's lower contact surface is used in
 // the experimental ride physics, with smooth transitions to the
 // live shallow-water field. The existing physical reflected kicker
 // and terminal bank are retained outside the inner peeling face.
 function bindRide(r,source=selected){
   if(!source?.frames||!source.frames[0].floor)return r;
   const sea=r.sea,data=source.frames;
   sea.liquidUnder=(x,z,base)=>{
     const a=phase(sea,data),localZ=(z-a.origin)/a.zScale,q=(x-sea.ridge(z))/a.width;
     if(localZ<Z0||localZ>Z1||q<-2.8||q>4.85||a.age>.89)return base;
     const edge=s(-5.9,-3.7,localZ)*(1-s(6.1,8.9,localZ)),weight=.84*edge*s(-2.8,-.65,q)*(1-s(3.45,4.85,q))*(1-s(.72,.89,a.age));
     if(weight<.001)return base;
     const key=Math.round(z*12);let row=a.cache.get(key);
     if(!row){const zz=key/12,lz=(zz-a.origin)/a.zScale,crest=sea.ridge(zz);
       const baseCrest=sea.heightBase(crest,zz),baseTrim=sea.heightBase(crest+3.15*a.width,zz),baseContact=sea.heightBase(crest+1.76,zz);
       const bakeCrest=bakedFloor(data,a.frame,0,lz),bakeTrim=bakedFloor(data,a.frame,3.15,lz),bakeContact=bakedFloor(data,a.frame,1.76/a.width,lz);
       const scale=Surf.clamp((baseCrest-baseTrim)/Math.max(.40,bakeCrest-bakeTrim),.66,1.65);
       const contactFix=baseTrim+(bakeContact-bakeTrim)*scale-baseContact;
       row={baseCrest,baseTrim,bakeTrim,scale,contactFix};a.cache.set(key,row);
     }
     // Preserve the board's established high-line contact and trim
     // anchors while smoothing the simulated face between them.
     const target=row.baseTrim+(bakedFloor(data,a.frame,q,localZ)-row.bakeTrim)*row.scale-row.contactFix*Math.exp(-Math.pow((q-1.76/a.width)/.72,2));
     return base+(target-base)*weight*s(.7,1.55,row.baseCrest);
   };
   sea.liquidFloor=(x,z,base)=>{
     const a=phase(sea,data),local=(z-a.origin)/a.zScale,q=(x-sea.ridge(z))/a.width;
     const under=sea.liquidUnder(x,z,base);
     if(local<=Z0||local>=Z1||q<=Q0||q>=Q1||a.age>=.96)return under;
     const k=Math.round(z*20),key='lift'+k;let lift=a.cache.get(key);
     if(lift===undefined){const m=liquidStrength(sea,k*.05);lift=(.95+.13*s(.8,2.8,m.h))*s(.02,.65,m.a)*(1+.08*s(-.7,6,local));a.cache.set(key,lift);}
     // Support is rasterized directly from the same welded mesh as the
     // renderer, including its shoreward deformation. It is not the
     // invisible analytic floor beneath the old scene.
     return under+supportHeight(data,a.frame,q,local)*lift;
   };
   sea.liquidContact=z=>{
     const a=phase(sea,data),local=(z-a.origin)/a.zScale;
     if(local<Z0||local>Z1||a.age>.92)return 1.76;
     const key='contact'+Math.round(z*16);if(a.cache.has(key))return a.cache.get(key);
     const m=liquidStrength(sea,z),lift=(.95+.13*s(.8,2.8,m.h))*s(.02,.65,m.a)*(1+.08*s(-.7,6,local));
     if(lift<.15){a.cache.set(key,1.76);return 1.76;}
     let limit=1.76;
     // Find the usable lower branch instead of letting the board jump
     // from the hollow face onto the top of the overturning liquid.
     for(let q=1.76;q<=3.05;q+=.055){
       let ok=true;for(const dz of [-.18,0,.18])for(const dx of [0,.14]){
         const h=supportHeight(data,a.frame,(q+dx)/a.width,local+dz/a.zScale)*lift;
         if(h>.45)ok=false;
       }
       if(ok){limit=q;break;}limit=q;
     }
     a.cache.set(key,limit);return limit;
   };
   return r;
 }
 function activate(source){selected=source;}
 function mapQ(q,h,local){return q*(1-.61*s(-.7,6.0,local)*s(.06,.8,h));}
 function create(scene,shader,data){
   // Share live water material and currents, but hide only the old
   // heightfield inside the replacement patch. The union's exact
   // flat boundary is welded into the surrounding water by position.
   const mat=shader.clone();mat.uniforms={...shader.uniforms,patchMode:{value:-1},patchBounds:{value:new THREE.Vector4()}};
   const mesh=new THREE.Mesh(new THREE.BufferGeometry(),mat);mesh.frustumCulled=false;scene.add(mesh);
   let attr=null,active=-1,rows=[],origin=0,enabled=false,zScale=1.10,width=1.06,sea=null,tips=new Map(),edges=[],marks=null,stamp=0;
   const heights=new Float32Array(NQ*NZ),baseYs=new Float32Array(NQ*NZ),baseFoam=new Float32Array(NQ*NZ),baseFlow=new Float32Array(NQ*NZ),baseInner=new Float32Array(NQ*NZ),ridge=new Float32Array(NZ),strength=new Float32Array(NZ),rowH=new Float32Array(NZ),rowTerm=new Float32Array(NZ);
   const R=new THREE.Ray(),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),H=new THREE.Vector3();
   const qStep=(Q1-Q0)/(NQ-1),zStep=(Z1-Z0)/(NZ-1),idx=(i,j)=>j*NQ+i;
   const qMin=()=>Q0*width+.12,qMax=()=>Q1*width-.12,zMin=()=>origin+Z0*zScale+.12,zMax=()=>origin+Z1*zScale-.12;
   function covers(x,z){
     if(!enabled||z<zMin()||z>zMax())return false;
     const q=x-sea.ridge(z);return q>qMin()&&q<qMax();
   }
   function setFrame(f){
     if(active===f)return;active=f;
     const {n,p,ix}=data[f],g=new THREE.BufferGeometry();
     const pos=new THREE.BufferAttribute(new Float32Array(n*3),3),
       surf=new THREE.BufferAttribute(new Float32Array(n*2),2),flow=new THREE.BufferAttribute(new Float32Array(n*2),2),
       inside=new THREE.BufferAttribute(new Float32Array(n),1),ground=new THREE.BufferAttribute(new Float32Array(n),1),
       crestQ=new THREE.BufferAttribute(new Float32Array(n),1);
     g.setAttribute('position',pos);g.setAttribute('surf',surf);g.setAttribute('flowUV',flow);g.setAttribute('inner',inside);g.setAttribute('ground',ground);g.setAttribute('crestQ',crestQ);
     const i2=new Uint16Array(ix.length);for(let i=0;i<ix.length;i+=3){i2[i]=ix[i];i2[i+1]=ix[i+2];i2[i+2]=ix[i+1];}g.setIndex(new THREE.BufferAttribute(i2,1));
     mesh.geometry.dispose();mesh.geometry=g;attr={pos,surf,flow,inside,ground,crestQ,p,ix:i2,height:new Float32Array(n),localQ:new Float32Array(n)};
     rows=Array.from({length:34},()=>Array.from({length:22},()=>[]));marks=new Uint32Array(i2.length/3);stamp=0;
     for(let i=0;i<i2.length;i+=3){
       let lo=Infinity,hi=-Infinity,ql=Infinity,qh=-Infinity;
       for(let j=0;j<3;j++){const n=i2[i+j]*3,z=p[n+2]/1000,q=mapQ(p[n]/1000,Math.max(0,p[n+1]/1000),z);lo=Math.min(lo,z);hi=Math.max(hi,z);ql=Math.min(ql,q);qh=Math.max(qh,q);}
       for(let k=Math.max(0,Math.floor((lo-Z0)*2));k<=Math.min(rows.length-1,Math.floor((hi-Z0)*2));k++)
         for(let j=Math.max(0,Math.floor((ql+4.5)/.65));j<=Math.min(21,Math.floor((qh+4.5)/.65));j++)rows[k][j].push(i);
     }
   }
   function lerp(a,b,t){return a+(b-a)*t}
   function samp(a,q,z){
     const u=Surf.clamp((q-Q0)/qStep,0,NQ-1.00001),v=Surf.clamp((z-Z0)/zStep,0,NZ-1.00001);
     const i=Math.floor(u),j=Math.floor(v),x=u-i,y=v-j,k=idx(i,j);
     return lerp(lerp(a[k],a[k+1],x),lerp(a[k+NQ],a[k+NQ+1],x),y);
   }
   function zs(a,local){const u=Surf.clamp((local-Z0)/zStep,0,NZ-1.00001),j=Math.floor(u);return lerp(a[j],a[j+1],u-j);}
   function update(r,time){
     sea=r.sea;const a0=phase(sea,data);origin=a0.origin;zScale=a0.zScale;width=a0.width;const age=a0.age;
     setFrame(a0.frame);tips=new Map();edges=[];
     let live=0;
     for(let j=0;j<NZ;j++){
       const local=Z0+j*zStep,z=origin+local*zScale,c=sea.ridge(z),l=sea.lip(z,true);
       ridge[j]=c;rowH[j]=l.h;rowTerm[j]=sea.terminalFoam(c+3.2,z);
       const a=s(-16,-9,c)*(1-s(4,11,c))*s(.20,.57,l.b)*s(.75,1.5,l.h);
       strength[j]=a*(1-rowTerm[j]*.92);live+=strength[j]>.19;
       for(let i=0;i<NQ;i++){const q=Q0+i*qStep,x=c+q*width;heights[idx(i,j)]=sea.heightUnderVolume(x,z);}
     }
     enabled=live>5&&age<.96;mesh.visible=enabled;shader.uniforms.patchMode.value=enabled?1:0;mat.uniforms.patchMode.value=enabled?-1:0;
     shader.uniforms.patchBounds.value.set(qMin(),qMax(),zMin(),zMax());
     mat.uniforms.patchBounds.value.set(qMin()-.065,qMax()+.065,zMin()-.065,zMax()+.065);
     if(!enabled)return edges;
     const {p,pos,surf,flow,inside,ground,crestQ,height,localQ}=attr;
     for(let i=0;i<pos.count;i++){
       const q=p[3*i]/1000,h=Math.max(0,p[3*i+1]/1000),local=p[3*i+2]/1000,z=origin+local*zScale;
       const c=zs(ridge,local),a=zs(strength,local),lift=(.95+.13*s(.8,2.8,zs(rowH,local)))*s(.02,.65,a);
       // The complete connected volume is warped continuously in crest
       // coordinates; its floor remains untouched by the lip transform.
       const mouth=s(-.7,6.0,local),mapped=mapQ(q,h,local);
       const x=c+mapped*width,y0=samp(heights,mapped,local);
       const dy=h*lift*(1+.08*mouth),y=y0+dy;
       height[i]=dy;localQ[i]=mapped;pos.setXYZ(i,x,y,-z);crestQ.setX(i,mapped*width);
       const foam=s(2.5,4.0,q)*s(.12,.45,dy)*(.72+.40*age)*a;
       surf.setXY(i,foam,a*s(.08,.5,dy));flow.setXY(i,x+dy*.72,z);
       inside.setX(i,a*s(.3,1.6,q)*s(.12,.6,dy)*.9);ground.setX(i,1-s(.03,.20,dy));
       if(dy>.28&&a>.20&&q>1.4){const key=Math.round(z*3),old=tips.get(key);if(!old||x>old.x)tips.set(key,{x,y,z});}
       if(i%29===0&&foam>.22&&z>r.z-12&&z<r.z+25)edges.push([x,y,-z,foam,.63]);
     }
     return edges;
   }
   // Sample the exact world-space base grid at patch positions. Matching
   // both geometry and material coordinates on its perimeter prevents
   // a visible ring or discontinuity around the replacement region.
   function finish(face){
     if(!enabled)return;
     const {pos,s:baseSurf,flowUV,inner,nx,nz}=face;
     function sampleRow(row,x){
       let a=0,b=nx-1;const start=row*nx;
       while(b-a>1){const m=(a+b)>>1;if(pos.getX(start+m)<x)a=m;else b=m;}
       const k=start+a,l=start+b,t=Surf.clamp((x-pos.getX(k))/Math.max(.0001,pos.getX(l)-pos.getX(k)));
       return [lerp(pos.getY(k),pos.getY(l),t),lerp(baseSurf.getX(k),baseSurf.getX(l),t),lerp(flowUV.getX(k),flowUV.getX(l),t),lerp(inner.getX(k),inner.getX(l),t)];
     }
     for(let j=0;j<NZ;j++){
       const local=Z0+j*zStep,z=origin+local*zScale,c=ridge[j];let a=0,b=nz-1;
       while(b-a>1){const m=(a+b)>>1;if(-pos.getZ(m*nx)<z)a=m;else b=m;}
       const t=Surf.clamp((z+pos.getZ(a*nx))/Math.max(.001,pos.getZ(a*nx)-pos.getZ(b*nx)));
       for(let i=0;i<NQ;i++){const q=Q0+i*qStep,x=c+q*width,k=idx(i,j),A=sampleRow(a,x),B=sampleRow(b,x);baseYs[k]=lerp(A[0],B[0],t);baseFoam[k]=lerp(A[1],B[1],t);baseFlow[k]=lerp(A[2],B[2],t);baseInner[k]=lerp(A[3],B[3],t);}
     }
     const o=attr;
     for(let i=0;i<o.pos.count;i++){
       const local=o.p[i*3+2]/1000,q=o.localQ[i],dy=o.height[i],z=origin+local*zScale,g=1-s(.04,.55,dy);
       const sampled=samp(baseYs,q,local),physical=samp(heights,q,local);
       const edge=Math.min(q*width-qMin(),qMax()-q*width,z-zMin(),zMax()-z);
       o.pos.setY(i,o.pos.getY(i)+(sampled-physical)*g+.012*(1-s(.02,.19,edge))*g);
       o.surf.setX(i,lerp(o.surf.getX(i),samp(baseFoam,q,local),g));
       o.flow.setXY(i,samp(baseFlow,q,local)+dy*.72,z);
       o.inside.setX(i,lerp(o.inside.getX(i),samp(baseInner,q,local),g));
     }
     o.pos.needsUpdate=o.surf.needsUpdate=o.flow.needsUpdate=o.inside.needsUpdate=o.ground.needsUpdate=o.crestQ.needsUpdate=true;
     mesh.geometry.computeVertexNormals();
   }
   function hit(from,to,allHits,endMargin=.055){
     if(!enabled)return false;
     const dir=to.clone().sub(from),len=dir.length();if(len<.01)return false;
     R.origin.copy(from);R.direction.copy(dir).normalize();
     const {pos,ix}=attr,minZ=Math.min(from.z,to.z),maxZ=Math.max(from.z,to.z);
     const a=Math.max(0,Math.floor(((-maxZ-origin)/zScale-Z0)*2)),b=Math.min(rows.length-1,Math.floor(((-minZ-origin)/zScale-Z0)*2));if(a>b)return false;
     const minX=Math.min(from.x,to.x)-.015,maxX=Math.max(from.x,to.x)+.015,minY=Math.min(from.y,to.y)-.015,maxY=Math.max(from.y,to.y)+.015;
     stamp++;if(stamp>=0xffffffff){marks.fill(0);stamp=1;}
     for(let row=a;row<=b;row++){
       const za=origin+(Z0+row*.5)*zScale,zb=za+.5*zScale;
       const t0=Math.abs(dir.z)>.0001?Surf.clamp((-za-from.z)/dir.z):0;
       const t1=Math.abs(dir.z)>.0001?Surf.clamp((-zb-from.z)/dir.z):1;
       const zz0=-(from.z+dir.z*t0),zz1=-(from.z+dir.z*t1);
       const q0=(from.x+dir.x*t0-sea.ridge(zz0))/width,q1=(from.x+dir.x*t1-sea.ridge(zz1))/width;
       const qa=Math.max(0,Math.floor((Math.min(q0,q1)-.32+4.5)/.65)),qb=Math.min(21,Math.floor((Math.max(q0,q1)+.32+4.5)/.65));
       for(let column=qa;column<=qb;column++)for(const j of rows[row][column]){
        const ti=j/3;if(marks[ti]===stamp)continue;marks[ti]=stamp;const a=ix[j],b=ix[j+1],c=ix[j+2];
       const ax=pos.getX(a),bx=pos.getX(b),cx=pos.getX(c);if(Math.max(ax,bx,cx)<minX||Math.min(ax,bx,cx)>maxX)continue;
       const ay=pos.getY(a),by=pos.getY(b),cy=pos.getY(c);if(Math.max(ay,by,cy)<minY||Math.min(ay,by,cy)>maxY)continue;
       const az=pos.getZ(a),bz=pos.getZ(b),cz=pos.getZ(c);if(Math.max(az,bz,cz)<minZ||Math.min(az,bz,cz)>maxZ)continue;
       A.set(ax,ay,az);B.set(bx,by,bz);C.set(cx,cy,cz);
       if(R.intersectTriangle(A,B,C,false,H)&&from.distanceTo(H)<len-endMargin&&covers(H.x,-H.z)){
         if(!allHits)return true;allHits.push(H.y);
       }
     }}return false;
   }
   function impactAt(z,sea,section){
     if(!enabled)return null;const k=Math.round(z*3);let tip=tips.get(k);
     if(!tip)for(const d of [-1,1,-2,2])if(tips.has(k+d)){tip=tips.get(k+d);break;}
     if(!tip)return null;
     const x=tip.x+sea.ridge(z)-sea.ridge(tip.z),y=tip.y+sea.height(x,z)-sea.height(tip.x,tip.z);
     const gap=Math.max(0,y-sea.height(x,z)),hitX=x+.30+.18*Math.sqrt(gap),hitY=sea.height(hitX,z)+.10;
     const rampEnergy=s(.40,1.30,sea.launchRamp(section.cx+6.35,z,section.cx).side)*(1-section.collapse*.85);
     const age=s(-9.2,-3.9,section.cx),power=section.alpha*s(.12,1.25,gap)*(.11+.89*Math.max(age,.65*section.collapse))*(1-.57*rampEnergy);
     return {tip:{x,y},hitX,hitY,gap,power,rampEnergy};
   }
   return {update,finish,hit,impactAt,covers,mesh,get origin(){return origin},get enabled(){return enabled}};
 }
 return {decode,load,create,bindRide,activate};
})();
if(typeof module==='object')module.exports=UnifiedWave;
