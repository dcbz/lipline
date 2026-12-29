// A visual aeration tracer on the actual recorded water-side velocity grid.
// Sources are loss of the measured overhanging air pocket and resolved foam
// droplets touching the fluid surface. It does not modify wave/board physics.
(function(root){
 function build(data,{pressureImpact=true}={}){
  if(data.splitFoam)return data;
  const clamp=(t,a=0,b=1)=>Math.max(a,Math.min(b,t)),mix=(a,b,t)=>a+(b-a)*t;
  let previous=null,prevTime=0,prevFrame=null;
  const grid=(arr,nx,nz,x,z)=>{
   x=clamp(x,0,nx-1.00001);z=clamp(z,0,nz-1.00001);const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,k=j*nx+i;
   return mix(mix(arr[k],arr[k+1],u),mix(arr[k+nx],arr[k+nx+1],u),v);
  };
  const long=data.bounds[3]>11;const [x0,x1,z0,z1]=data.bounds,[sx,sz]=data.supportGrid,dx=(x1-x0)/(sx-1),dz=(z1-z0)/(sz-1);
  const sources=(f,prevFrame,i,j,k,q,w,wallDistance,dt,vz)=>{
    const old=grid(prevFrame.aperture,sx,sz,q,w)*.001,now=grid(f.aperture,sx,sz,q,w)*.001;
    const dh=(grid(f.support,sx,sz,q,w)-grid(prevFrame.support,sx,sz,q,w))*.001;
    let impact=clamp((old-now)/Math.max(.03,dt)*.15)*clamp(old/.7)*(1-.6*clamp(now/.9));
    let plunge=clamp(dh/.30)*clamp(old/.65)*(1-clamp(now/.8));
    if(long){
      // The long barrel moves laterally; do not interpret a moving
      // hollow as a collapse. Deposit only at genuinely closing rows
      // and fully landed points, keeping the live face clean.
      const row=Math.max(0,Math.min(sz-1,Math.round(w))),prior=prevFrame.rows[row],present=f.rows[row];
      const closing=clamp((prior.ap-present.ap)/Math.max(.03,dt)*.35)+clamp(present.closure)*.45;
      const landed=1-clamp(now/.55);
      impact*=landed*clamp(closing);plunge*=landed*clamp(closing);
      // The downline pocket can stay open while the shoreward tip of
      // the lip lands beside it. Detect that impact only at the previous
      // measured lip edge, with a closed gap, rising lower surface and
      // positive measured pressure impulse. A moving hollow or isolated
      // whitecap without those contact conditions cannot create a plume.
      const x=x0+q*dx,nearLip=Math.abs(x-prior.endX)<1.05;
      if(pressureImpact&&nearLip&&wallDistance>1.6&&old>.60&&now<.30&&dh>.12&&f.velocity&&prevFrame.velocity){
        const pressureImpulse=(f.velocity.values[k*5+4]-prevFrame.velocity.values[k*5+4])*.01;
        const contact=clamp(old/.95)*clamp((.30-now)/.20)*clamp(dh/.75)*clamp((pressureImpulse-1.5)/5.5);
        impact=Math.max(impact,contact);
      }
    }
    // Foam generated at the measured reflecting cross-shore wall:
    // inject only where the recorded velocity actually turns back
    // downline (+z), then advect with the physical current.
    let wallSource=0;
    if(['hollow','aframe'].includes(data.swell)&&wallDistance>=0&&wallDistance<1.6&&prevFrame.velocity){
      const prevVz=prevFrame.velocity.values[k*5+3]*.001;
      const proximity=clamp((1.6-wallDistance)/1.25);
      const reflected=clamp((vz-prevVz)/Math.max(.03,dt)*.22)*clamp(vz/.75);
      wallSource=proximity*clamp(reflected*.78+clamp(dh/.30)*clamp(vz/.75)*.24);
    }
    return [clamp(impact*.83+plunge*.4),clamp(wallSource)];
  };
  // Existing LOK3 bundles already contain advected surface foam and the
  // merged instantaneous injection. Keep those bytes exactly as baked,
  // and derive two independent visual emission channels from the same
  // physical samples. Skip all cells whose combined source is zero.
  if(data.bakedFoam){
    let prior=null,priorTime=0;
    for(const f of data.frames){
      const v=f.velocity;if(!v)continue;
      const lip=f.lipImpactMap=new Uint8Array(v.nx*v.nz),reflection=f.wallImpactMap=new Uint8Array(v.nx*v.nz);
      if(prior&&f.impactMap){
        const dt=f.time-priorTime,wall=data.wall;
        for(let k=0;k<f.impactMap.length;k++){
          const i=k%v.nx,j=Math.floor(k/v.nx),x=v.x+i*v.step,z=v.z+j*v.step;
          if(x<x0||x>x1||z<z0||z>z1)continue;
          if(!f.impactMap[k]){
            // Check only the small band beside the physical previous
            // hanging lip; avoid broad new scans over the entire ocean.
            if(!long||!pressureImpact)continue;
            const row=Math.max(0,Math.min(sz-1,Math.round((z-z0)/dz))),p=prior.rows[row];
            if(p.ap<.7||Math.abs(x-p.endX)>1.05)continue;
          }
          const distance=wall?(z-wall.rawZ0-wall.slope*(x-wall.rawX0))/Math.hypot(1,wall.slope):z+6;
          if(wall&&distance<0)continue;
          const sig=sources(f,prior,i,j,k,(x-x0)/dx,(z-z0)/dz,distance,dt,v.values[k*5+3]*.001);
          lip[k]=Math.round(255*sig[0]);reflection[k]=Math.round(255*sig[1]);
        }
      }
      prior=f;priorTime=f.time;
    }
    data.splitFoam=true;return data;
  }
  for(const f of data.frames){
   if(!f.velocity)continue;
   const v=f.velocity,{nx,nz}=v;const field=new Float32Array(nx*nz),injection=new Uint8Array(nx*nz),lip=new Uint8Array(nx*nz),reflection=new Uint8Array(nx*nz),dt=f.time-prevTime,decay=Math.exp(-dt*.81);
   for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i,x=v.x+i*v.step,z=v.z+j*v.step,q=(x-x0)/dx,w=(z-z0)/dz;
    if(x<x0||x>x1||z<z0||z>z1||!previous)continue;
    const wall=data.wall;
    const wallDistance=wall?(z-wall.rawZ0-wall.slope*(x-wall.rawX0))/Math.hypot(1,wall.slope):z+6;
    if(wall&&wallDistance<0)continue;
    const vx=v.values[k*5+1]*.001,vz=v.values[k*5+3]*.001;
    // Semi-Lagrangian transport follows simulated horizontal velocities.
    // A small neighbouring average disperses entrained bubbles.
    const a=i-vx*dt/v.step,b=j-vz*dt/v.step,spread=Math.min(.30,dt*4);
    const adv=grid(previous,nx,nz,a,b)*(1-spread)+spread*.25*(grid(previous,nx,nz,a+.7,b)+grid(previous,nx,nz,a-.7,b)+grid(previous,nx,nz,a,b+.7)+grid(previous,nx,nz,a,b-.7));
    const sig=sources(f,prevFrame,i,j,k,q,w,wallDistance,dt,vz);
    lip[k]=Math.round(255*sig[0]);reflection[k]=Math.round(255*sig[1]);
    const source=Math.max(sig[0],sig[1]);injection[k]=Math.round(255*source);field[k]=clamp(Math.max(adv*decay,source));
   }
   if(f.droplets)for(let k=0;k<f.droplets.length;k+=4){
    const x=f.droplets[k]*.001,y=f.droplets[k+1]*.001,z=f.droplets[k+2]*.001,r=f.droplets[k+3]*.001;
    const level=grid(f.support,sx,sz,(x-x0)/dx,(z-z0)/dz)*.001;
    // Only droplets actually arriving at the water surface replenish foam.
    if(y-level>r+.3||y<level-.5)continue;
    const ii=Math.round((x-v.x)/v.step),jj=Math.round((z-v.z)/v.step),rad=Math.max(1,Math.ceil(r/v.step));
    for(let j=Math.max(0,jj-rad);j<=Math.min(nz-1,jj+rad);j++)for(let i=Math.max(0,ii-rad);i<=Math.min(nx-1,ii+rad);i++){
     const d=Math.hypot(i-ii,j-jj)/rad;field[j*nx+i]=Math.max(field[j*nx+i],clamp(1-d)*clamp(r*2));
    }
   }
   f.foamMap=Uint8Array.from(field,x=>Math.round(255*x));f.impactMap=injection;f.lipImpactMap=lip;f.wallImpactMap=reflection;
   previous=field;prevTime=f.time;prevFrame=f;
  }
  data.splitFoam=true;return data;
 }
 const api={build};if(typeof module==='object')module.exports=api;else root.CFDFoam=api;
})(typeof globalThis==='object'?globalThis:this);
