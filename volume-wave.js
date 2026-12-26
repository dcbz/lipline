// Offline 3-D liquid shell adapted to the live solved contact floor.
// The baked q / clearance / z vertices contain multiple vertical surfaces;
// the shell is not a heightfield and is never the board's support surface.
const VolumeWave=(()=>{
  let frames=null;
  async function load(){
    if(frames)return frames;
    const manifest=await fetch('wave-assets/volume.json').then(r=>{if(!r.ok)throw Error('Missing liquid manifest');return r.json()});
    frames=await Promise.all(Array.from({length:manifest.frames},async(_,i)=>{
      const b=await fetch('wave-assets/shell-'+String(i).padStart(2,'0')+'.bin').then(r=>{if(!r.ok)throw Error('Missing liquid frame '+i);return r.arrayBuffer()});
      return decode(b);
    }));return frames;
  }
  function decode(b){
    const h=new DataView(b),n=h.getUint32(0,true),m=h.getUint32(4,true);
    if(!n||m%3||8+n*6+m*2!==b.byteLength)throw Error('Bad liquid mesh');
    const p=new Int16Array(b,8,n*3),ix=new Uint16Array(b,8+n*6,m);
    return {p,ix,n};
  }
  const s=(a,b,x)=>{const t=Surf.clamp((x-a)/(b-a));return t*t*(3-2*t)};
  const ga=x=>Math.exp(-x*x);
  function authoredFloor(q,z){
    const h=2.35+.73*ga((z-1)/3.8)+.12*Math.sin(z*.94);
    return .14+h*ga((q+.1)/3.25)*(1-s(.05,2.15,q))+1.56*ga((q-5.05)/1.16)*ga((z-3.9)/2.4)+.08*Math.sin(q*1.8+z*.66);
  }
  function create(scene,shader,data){
    const mesh=new THREE.Mesh(new THREE.BufferGeometry(),shader);mesh.frustumCulled=false;scene.add(mesh);
    let active=-1,attr=null,rows=[],map=[],origin=0,enabled=false,edges=[],tips=new Map();
    const R=new THREE.Ray(),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),H=new THREE.Vector3();
    function setFrame(f){
      if(active===f)return;active=f;
      const {n,ix,p}=data[f],g=new THREE.BufferGeometry();
      const pos=new THREE.BufferAttribute(new Float32Array(n*3),3),surf=new THREE.BufferAttribute(new Float32Array(n*2),2),flow=new THREE.BufferAttribute(new Float32Array(n*2),2),inside=new THREE.BufferAttribute(new Float32Array(n),1),ground=new THREE.BufferAttribute(new Float32Array(n),1);
      g.setAttribute('position',pos);g.setAttribute('surf',surf);g.setAttribute('flowUV',flow);g.setAttribute('inner',inside);g.setAttribute('ground',ground);
      // The change of handedness (simulation z -> Three.js -z) flips winding.
      const i2=new Uint16Array(ix.length);for(let i=0;i<ix.length;i+=3){i2[i]=ix[i];i2[i+1]=ix[i+2];i2[i+2]=ix[i+1];}g.setIndex(new THREE.BufferAttribute(i2,1));
      mesh.geometry.dispose();mesh.geometry=g;attr={pos,surf,flow,inside,ground,p,ix:i2};
      // Static baked-z bins. The transform preserves longitudinal order.
      rows=Array.from({length:28},()=>[]);
      for(let i=0;i<i2.length;i+=3){let lo=Infinity,hi=-Infinity;for(let j=0;j<3;j++){const z=p[3*i2[i+j]+2]/1000;lo=Math.min(lo,z);hi=Math.max(hi,z);}
        for(let k=Math.max(0,Math.floor((lo+7)*1.5));k<=Math.min(rows.length-1,Math.floor((hi+7)*1.5));k++)rows[k].push(i);}
    }
    let zScale=1;
    function update(r,time){
      const sea=r.sea,guess=sea.time*9.36+3,terminal=sea.spot.length-2.1;
      // Locate actual crest by its measured shoreward position. The asset
      // follows the ocean, not the player or camera.
      let best=Infinity;origin=guess;
      for(let z=guess-17;z<=guess+17;z+=.35){const d=Math.abs(sea.ridge(z)+8.1);if(d<best){best=d;origin=z;}}
      const slope=(sea.ridge(origin+.35)-sea.ridge(origin-.35))/.70;
      if(Math.abs(slope)>.15)origin+=Surf.clamp(-(sea.ridge(origin)+8.1)/slope,-.35,.35);
      // Use the stable hollow section for trim. The final bank consumes
      // successive baked frames, representing the actual falling volume.
      const age=Surf.clamp((sea.time-(terminal-.85))*.85,0,1);
      let f=Math.min(data.length-1,Math.floor(age*(data.length-1)));
      setFrame(f);zScale=1.06;edges=[];tips=new Map();
      const {p,pos,surf,flow,inside,ground}=attr;
      const sectionCache=new Map(),value=(z)=>{
        const k=Math.round(z*10),zz=k*.1;
        if(!sectionCache.has(k)){const l=sea.lip(zz),c=sea.ridge(zz),a=s(-16,-9.0,c)*(1-s(4,11,c))*s(.20,.57,l.b)*s(.75,1.5,l.h);sectionCache.set(k,{c,l,a});}return sectionCache.get(k);
      };
      let live=0;
      for(let i=0;i<pos.count;i++){
        const q=p[3*i]/1000,dy=p[3*i+1]/1000,local=p[3*i+2]/1000,z=origin+local*zScale;
        const {l,a}=value(z),cz=sea.ridge(z);
        // The captured bounded simulation is not an infinite tube. Ease
        // the cropped ends into the live liquid instead of leaving a
        // square-cut sheet when a new seed exposes its outer boundary.
        const edgeWindow=s(-6.12,-4.15,local)*(1-s(6.05,8.80,local));
        const strength=a*edgeWindow*(1-sea.terminalFoam(cz+q,z)*.92);
        const mouth=s(.5,6.4,local),width=(1.09+(sea.spot.width-3.26)*.09)*(1-.58*mouth)*(.52+.48*edgeWindow),x=Math.min(14.6,cz+q*width);
        const y0=sea.height(x,z),lift=(.92+.22*s(.8,2.8,l.h))*s(.05,.70,strength);
        // All contact points still evaluate the actual shallow-water
        // surface. Only the OFFLINE volume extends above it.
        const trimFloor=sea.height(cz+3.15,z);
        // Preserve the baked arc's vertical shape in world space. Only
        // its near-contact seam conforms to the actual planing surface.
        // Adding the full live height at EVERY roof vertex sheared the
        // curved sheet into a second vertical wall beside the face.
        const bakedY=authoredFloor(q,local)+dy;
        const roof=trimFloor+(bakedY-authoredFloor(3.15,local))*.96+.54*mouth;
        const blend=s(.03,.72,dy);
        const clearance=Math.max(.02,roof-y0)*blend+dy*(1-blend);
        const y=y0+clearance*lift-.16*(1-strength)-.10*(1-edgeWindow);
        live+=lift>.1&&dy>.1;
        pos.setXYZ(i,x,y,-z);
        const aeration=s(2.60,3.70,q)*s(.12,.45,dy)*(.68+.44*age)*strength;
        if(dy*lift>.28&&strength>.20&&q>1.5){const key=Math.round(z*3),prev=tips.get(key);if(!prev||x>prev.x)tips.set(key,{x,y,z});}
        surf.setXY(i,aeration*.74,strength);flow.setXY(i,q+dy*.65,z);inside.setX(i,s(.3,1.6,q)*s(.18,.65,dy)*strength*.85);ground.setX(i,0);
        if(i%11===0&&aeration>.19&&z>r.z-12&&z<r.z+25)edges.push([x,y,-z,aeration,.63]);
      }
      enabled=live>15&&age<.96;mesh.visible=enabled;
      pos.needsUpdate=surf.needsUpdate=flow.needsUpdate=inside.needsUpdate=true;
      mesh.geometry.computeVertexNormals();
      return edges;
    }
    function hit(from,to,allHits,endMargin=.055){
      if(!enabled)return false;
      const dir=to.clone().sub(from),len=dir.length();if(len<.01)return false;
      R.origin.copy(from);R.direction.copy(dir).normalize();
      const {pos,ix}=attr,minZ=Math.min(from.z,to.z),maxZ=Math.max(from.z,to.z);
      const a=Math.max(0,Math.floor(((-maxZ-origin)/zScale+7)*1.5)),b=Math.min(rows.length-1,Math.floor(((-minZ-origin)/zScale+7)*1.5));
      if(a>b)return false;
      const minX=Math.min(from.x,to.x)-.015,maxX=Math.max(from.x,to.x)+.015,minY=Math.min(from.y,to.y)-.015,maxY=Math.max(from.y,to.y)+.015;
      const seen=new Set();
      for(let row=a;row<=b;row++)for(const j of rows[row]){
        if(seen.has(j))continue;seen.add(j);const a=ix[j],b=ix[j+1],c=ix[j+2];
        const ax=pos.getX(a),bx=pos.getX(b),cx=pos.getX(c);if(Math.max(ax,bx,cx)<minX||Math.min(ax,bx,cx)>maxX)continue;
        const ay=pos.getY(a),by=pos.getY(b),cy=pos.getY(c);if(Math.max(ay,by,cy)<minY||Math.min(ay,by,cy)>maxY)continue;
        const az=pos.getZ(a),bz=pos.getZ(b),cz=pos.getZ(c);if(Math.max(az,bz,cz)<minZ||Math.min(az,bz,cz)>maxZ)continue;
        A.set(ax,ay,az);B.set(bx,by,bz);C.set(cx,cy,cz);
        if(R.intersectTriangle(A,B,C,false,H)&&from.distanceTo(H)<len-endMargin){if(!allHits)return true;allHits.push(H.y);}
      }return false;
    }
    function impactAt(z,sea,section){
      if(!enabled)return null;
      const k=Math.round(z*3);let tip=tips.get(k);
      if(!tip)for(const d of [-1,1,-2,2])if(tips.has(k+d)){tip=tips.get(k+d);break;}
      if(!tip)return null;
      const x=tip.x+sea.ridge(z)-sea.ridge(tip.z),y=tip.y+sea.height(x,z)-sea.height(tip.x,tip.z);
      const gap=Math.max(0,y-sea.height(x,z)),hitX=x+.30+.18*Math.sqrt(gap),hitY=sea.height(hitX,z)+.10;
      const rampEnergy=s(.40,1.30,sea.launchRamp(section.cx+6.35,z,section.cx).side)*(1-section.collapse*.85);
      const age=s(-9.2,-3.9,section.cx),power=section.alpha*s(.12,1.25,gap)*(.11+.89*Math.max(age,.65*section.collapse))*(1-.57*rampEnergy);
      return {tip:{x,y},hitX,hitY,gap,power,rampEnergy};
    }
    return {update,hit,impactAt,mesh,get origin(){return origin},get enabled(){return enabled}};
  }
  return {decode,load,create};
})();
if(typeof module==='object')module.exports=VolumeWave;
