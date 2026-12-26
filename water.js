// A plunging wave cross-section built as a connected rounded spline.
// The crest turns over, its underside rejoins the physical riding face,
// and everything outside the crest band is the actual solved heightfield.
function makePlungingSection(sea,z,time){
  const clamp=Surf.clamp,ss=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
  const l=sea.lip(z),left=sea.lip(z-.65),right=sea.lip(z+.65);
  const coherent=Math.max(Math.abs(left.x-l.x),Math.abs(right.x-l.x))<2.4;
  // Use the exact gameplay ridge for the face. Smooth strength rather than
  // shifting the ridge, which would decouple the rider from the mesh.
  const cx=l.x,h=sea.height(cx,z);
  const wedge=coherent?.6*l.wedge+.2*(left.wedge+right.wedge):l.wedge;
  const reach=coherent?.64*l.reach+.18*(left.reach+right.reach):l.reach;
  const strength=ss(.17,.67,l.b)*ss(.65,1.35,h);
  const bank=Math.max(ss(-14.8,-6.5,cx),wedge*.84,l.closeout*.88);
  const end=(1-ss(8.3,13.2,cx))*(1-l.endFoam*.82);
  const alpha0=strength*bank*end*ss(1.30,2.45,reach)*(coherent?1:.25);
  const join=1.65,leftQ=-2.65,crestQ=-.60,tipQ=.63,endQ=join;
  const plunge=ss(-11,0,cx)*(1-ss(8.8,13,cx));
  const targetR=clamp(reach*.98+.18*plunge,2.55,4.45);
  const crown=1.17+.39*wedge+.17*l.closeout+.10*Math.sin(z*.43-time*.78);
  const base=x=>sea.height(cx+x,z);
  const available=h+crown*.56-base(targetR);
  // A crest projects outward and plunges down as the bank steepens it:
  // leave a hollow under the lip until the jet actually reaches the flats.
  const drop=clamp(Math.min(.24+1.86*plunge*plunge+.35*wedge,available*.82),.20,2.10);
  // Smoothly collapse the overturning width back into a spilling crest
  // when the reflected shoulder rises into the lip. No on/off row topology.
  const room=available-drop;
  const alpha=alpha0*ss(.07,.38,room);
  const w=ss(.09,.76,alpha);
  const R=tipQ+(targetR-tipQ)*w;
  const crestX=crestQ*(1-w);
  const curling=R>join+.08;
  // The three branches always share endpoints. While R is less than join
  // they are monotone forward; when R exceeds join, the underside reverses.
  // At every overlapping x: floor <= underside <= upper. No self-crossing.
  const upper=x=>{
    const y0=base(x),t=clamp(Math.max(0,x)/Math.max(.63,R));
    const crownY=h+crown*(.68+.72*Math.sin(Math.PI*t))-drop*ss(.39,1,t);
    const desired=x<0?y0+crown*.5*ss(-1.6,0,x):Math.max(crownY,y0+.24);
    return y0+(desired-y0)*w;
  };
  function point(q,y0){
    if(q<=leftQ||q>=endQ||w<.0001)return {x:cx+q,y:y0};
    if(q<=crestQ){
      const t=(q-leftQ)/(crestQ-leftQ),x=leftQ+(crestX-leftQ)*t;
      return {x:cx+x,y:upper(x)};
    }
    if(q<=tipQ){
      const t=(q-crestQ)/(tipQ-crestQ),tw=t+(Math.sin(Math.PI*.5*t)-t)*w;
      const x=crestX+(R-crestX)*tw;
      return {x:cx+x,y:upper(x)};
    }
    const t=(q-tipQ)/(endQ-tipQ),tw=t+(1-Math.cos(Math.PI*.5*t)-t)*w;
    const x=R+(join-R)*tw;
    const f=1-tw,lo=base(x),hi=upper(x);
    // Keep a finite underside thickness right up to the rounded tip.
    // Round the physical lip tip (vertical tangent on its inside).
    const hollow=f<.62?.80*Math.pow(f/.62,.40):1-.20*Math.sqrt((1-f)/.38);
    const separation=f+(hollow-f)*w;
    return {x:cx+x,y:lo+(hi-lo)*separation};
  }
  let front=cx+join,top=h;
  front=Math.max(front,cx+R);
  for(let k=0;k<=22;k++)top=Math.max(top,upper(crestX+(R-crestX)*k/22));
  return {l,cx,h,alpha,front,top,wedge,reach,point,join,R,curling,plunge,drop};
}
function buildWater(scene, mobile) {
  const shader = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      rider: { value: new THREE.Vector3() },
      travel: { value: 0 },
      wake: { value: 1 },

    },
    vertexShader: `
 attribute vec2 surf, flowUV;
 varying vec2 vSurf, vFlow;
 varying vec3 p,n;
 void main(){
 p=position; n=normal; vSurf=surf; vFlow=flowUV;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `
 uniform float time,travel,wake;
 uniform vec3 rider;
 varying vec3 p,n;
 varying vec2 vSurf, vFlow;
 float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 float brush(vec2 p){
 vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
 }
 // Irregular cellular edges give whitewater bubbles and lace, not smooth
 // noise blobs; evaluate only in frothy regions of the wave.
 float cellEdge(vec2 p){
   vec2 g=floor(p), f=fract(p);
   float first=20.,second=20.;
   for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
     vec2 c=vec2(float(i),float(j)),k=g+c;
     vec2 jitter=vec2(hash(k),hash(k+vec2(31.7,18.3)));
     vec2 v=c+jitter-f;float d=dot(v,v);
     if(d<first){second=first;first=d;}else if(d<second)second=d;
   }
   return sqrt(second)-sqrt(first);
 }
 void main(){
 vec3 eye=normalize(cameraPosition-p), raw=normalize(n), norm=raw;
 if(dot(norm,eye)<0.)norm=-norm;
 float d=length(cameraPosition-p),nearFade=1.-smoothstep(8.,43.,d);
 // Advected patterns and multiscale normal detail flow around the lip.
 vec2 uv=vec2(vFlow.x+p.y*.62,vFlow.y+p.y*.23)+vec2(-time*1.28,-time*.37);
 vec2 warp=vec2(brush(uv*.53),brush(uv*.52+19.))-0.5;
 vec2 flow=uv+warp*1.18;
 float wide=brush(flow*vec2(.46,2.3));
 float ribbon=brush(flow*vec2(1.15,9.1)+wide*1.7);
 float fine=brush(flow*vec2(3.4,22.)+ribbon);
 // Correlated noise gradients, not periodic sine bands; far-field
 // detail fades out instead of aliasing into a repeated checkerboard.
 vec2 g=flow*vec2(1.8,5.2);
 float nx=brush(g+vec2(.12,0.))-brush(g-vec2(.12,0.));
 float nz=brush(g+vec2(0.,.10))-brush(g-vec2(0.,.10));
 vec3 N=normalize(norm+nearFade*vec3(nx*.39+(ribbon-.5)*.08,(fine-.5)*.05,nz*.36));
 vec3 sun=normalize(vec3(.62,.34,-.76));
 vec3 reflected=reflect(-eye,N);
 float ndv=max(.0,dot(N,eye));
 float fres=.035+.965*pow(1.-ndv,5.8);
 float skyHeight=sqrt(clamp(reflected.y,0.,1.));
 vec3 sky=mix(vec3(.57,.75,.90),vec3(.14,.39,.74),skyHeight);
 float glint=max(0.,dot(reflected,sun));
 float crest=smoothstep(.2,3.2,p.y);
 float translucency=clamp(crest*.58+(1.-abs(norm.y))*.32+vSurf.y*.27,0.,1.);
 vec3 deep=vec3(.008,.085,.19),blue=vec3(.014,.25,.39),teal=vec3(.016,.53,.57);
 vec3 water=mix(deep,blue,.36+.44*wide);
 water=mix(water,teal,translucency*(.76+.24*ribbon));
 water*=mix(.73,1.10,smoothstep(-.45,.7,raw.y));
 water*=.70+.43*ribbon*nearFade;
 water+=vec3(.025,.12,.16)*smoothstep(.68,.86,ribbon)*nearFade;
 vec3 color=mix(water,sky,.06+.45*fres);
 float shimmer=mix(.63,.32+.68*smoothstep(.25,.80,fine),nearFade);
 color+=vec3(.47,.32,.14)*pow(glint,7.)*shimmer;
 color+=vec3(.88,.72,.38)*pow(glint,36.)*(.55+.45*nearFade);
 color=mix(color,vec3(1.,.96,.82),smoothstep(.958,.998,glint+.045*ribbon)*shimmer);
 // Dense cap and roller with porous holes, white cells and foamy edges.
 vec3 rel=p-rider;
 float back=rel.z;
 float rail=abs(abs(rel.x+back*travel)-.265-max(back,0.)*.34);
 float wakeFoam=wake*smoothstep(-.28,.14,back)*(1.-smoothstep(1.7,5.8,back))*exp(-rail*5.0);
 vec2 foamUV=vec2(p.x*.88+p.y*.72,p.z*.91+p.y*.17)+vec2(-time*.55,time*.42)+warp*.22;
 float b=brush(foamUV*2.9);
 float m=brush(foamUV*10.7+b*2.1);
 float micro=brush(foamUV*38.+m*2.8);
 float cells=1.-abs(2.*m-1.);
 float lace=smoothstep(.68,.94,cells)*smoothstep(.24,.60,micro);
 float froth=clamp(vSurf.x+wakeFoam*.83+.92*clamp((p.x-13.35)*.85,0.,1.),0.,1.9);
 float edgeF=froth+.47*(b-.5)+.27*(m-.5);
 float core=smoothstep(.26,.68,edgeF);
 float foam=0.,edge=0.,porous=0.;
 if(edgeF>.10){
   vec2 perturb=vec2(brush(foamUV*9.2+7.),brush(foamUV*8.6-11.))-.5;
   vec2 warpedFoam=foamUV+perturb*.20+warp*.09;
   float cellular=cellEdge(warpedFoam*18.5);
   edge=(1.-smoothstep(.015,.06,cellular))*(.24+.45*micro);
   float tiny=smoothstep(.77,.94,1.-abs(2.*brush(warpedFoam*34.)-1.));
   porous=smoothstep(.09,.29,cellular)*smoothstep(.24,.69,m);
   float holes=1.-.35*porous*(1.-smoothstep(.72,1.22,froth));
   foam=max(core*holes,smoothstep(.13,.58,edgeF)*max(edge*.08,tiny*.08));
   edge=max(edge,tiny*.48);
 }
 vec3 shadow=vec3(.36,.58,.71),milk=vec3(.98,1.,1.);
 float luminance=smoothstep(.12,.71,.28*b+.22*m+.20*micro+.22*edge+.26*froth);
 vec3 whitewater=mix(shadow,milk,luminance);
 whitewater=mix(whitewater,vec3(1.,.995,.96),edge*.09+smoothstep(.66,.88,micro)*.23);
 whitewater*=.80+.20*smoothstep(-.45,.75,norm.y);
 color=mix(color,whitewater,foam);
 color=mix(color,vec3(.18,.37,.52),core*porous*.19);
 color*=1.-.25*wake*exp(-rel.x*rel.x*5.-rel.z*rel.z*1.9);
 color=mix(color,vec3(.69,.82,.90),1.-exp(-.000055*d*d));
 gl_FragColor=vec4(clamp(color,0.,1.),1.);
 }`,
  });
  function grid(nx, nz) {
    const g = new THREE.BufferGeometry(),
      idx = [];
    const pos = new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3),
      s = new THREE.BufferAttribute(new Float32Array(nx * nz * 2), 2),
      flowUV = new THREE.BufferAttribute(new Float32Array(nx*nz*2),2);
    for (let i = 0; i < nz - 1; i++)
      for (let j = 0; j < nx - 1; j++) {
        const k = i * nx + j;
        idx.push(k, k + 1, k + nx, k + nx, k + 1, k + nx + 1);
      }
    g.setAttribute('position', pos);
    g.setAttribute('surf', s);g.setAttribute('flowUV',flowUV);
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, shader);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return {
      pos, mesh,
      s, flowUV,
      nx,
      nz,
      refresh() {
        pos.needsUpdate = s.needsUpdate = flowUV.needsUpdate = true;
        g.computeVertexNormals();
      },
    };
  }
  const face=grid(mobile?137:193,mobile?144:205),spray=[],sections=[];
  // A separate plunging jet. A heightfield can't represent an aerated
  // curtain falling through air; this skin bridges lip to impact only in
  // sections actually breaking, leaving the advancing tube mouth clear.
  const jetRows=mobile?100:148,jetCols=14,jetGeo=new THREE.BufferGeometry();
  const jetPos=new THREE.BufferAttribute(new Float32Array(jetRows*jetCols*3),3);
  const jetData=new THREE.BufferAttribute(new Float32Array(jetRows*jetCols*2),2);
  const jetIdx=[];
  for(let j=0;j<jetRows-1;j++)for(let i=0;i<jetCols-1;i++){
    const k=j*jetCols+i;jetIdx.push(k,k+1,k+jetCols,k+jetCols,k+1,k+jetCols+1);
  }
  jetGeo.setAttribute('position',jetPos);jetGeo.setAttribute('jetData',jetData);jetGeo.setIndex(jetIdx);
  const jetMat=new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{time:{value:0}},
    vertexShader:`attribute vec2 jetData; varying vec2 vJet; varying vec3 world;
      void main(){world=position;vJet=jetData;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time;varying vec2 vJet;varying vec3 world;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){vec2 uv=vec2(world.z*3.9,world.y*1.6+time*4.2);
        float strand=n(uv*vec2(3.5,.45)),cloud=n(uv*vec2(.8,1.9)),fine=n(uv*vec2(14.,8.));
        float a=smoothstep(.25,.65,vJet.x)*smoothstep(.25,.67,.45*strand+.35*cloud+.20*fine);
        a*=smoothstep(.02,.29,vJet.y)*(1.-.24*smoothstep(.78,1.,vJet.y));
        if(a<.025)discard;
        vec3 c=mix(vec3(.36,.60,.72),vec3(.97,1.,1.),smoothstep(.12,.78,.51*strand+.32*cloud+.17*fine+.14*vJet.y));
        gl_FragColor=vec4(c,a*.90);}`
  });
  const jetMesh=new THREE.Mesh(jetGeo,jetMat);jetMesh.frustumCulled=false;jetMesh.renderOrder=2;face.mesh.add(jetMesh);
  // Entrained air: tightly packed overlapping, expanding billows at the
  // impact line. Separate from fine ballistic spray and the falling jet.
  // Camera-facing quads avoid the small hardware point-size limit.
  const cloudPerRow=12,cloudCount=jetRows*cloudPerRow;
  const cloudGeo=new THREE.InstancedBufferGeometry();
  cloudGeo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  cloudGeo.setIndex([0,1,2,2,1,3]);
  const cloudCenter=new THREE.InstancedBufferAttribute(new Float32Array(cloudCount*3),3);
  const cloudStyle=new THREE.InstancedBufferAttribute(new Float32Array(cloudCount*4),4);
  cloudGeo.setAttribute('center',cloudCenter);cloudGeo.setAttribute('puff',cloudStyle);cloudGeo.instanceCount=cloudCount;
  const cloudMat=new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`attribute vec3 center;attribute vec4 puff;varying vec2 vPuffUV;varying float alpha,seed;
      void main(){
        vec4 view=viewMatrix*vec4(center,1.);
        vPuffUV=position.xy;seed=puff.w;alpha=puff.z*smoothstep(.7,2.75,-view.z);
        if(alpha<.025){gl_Position=vec4(2.,2.,2.,1.);return;}
        view.xy+=position.xy*puff.xy;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`varying vec2 vPuffUV;varying float alpha,seed;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        if(alpha<.025)discard;
        vec2 p=vPuffUV;float n=noise(p*5.+seed*11.),f=noise(p*17.+seed*23.);
        float dist=length(p)+.19*(n-.5)+.08*(f-.5);
        float body=1.-smoothstep(.48,1.0,dist);
        float a=alpha*body*(.73+.27*f);
        if(a<.025)discard;
        float light=smoothstep(-.9,.8,p.y+.4*n);
        vec3 water=mix(vec3(.58,.76,.85),vec3(.995,1.,1.),.42+.58*light);
        water+=.06*(f-.5);
        gl_FragColor=vec4(water,a);
      }`
  });
  const cloudMesh=new THREE.Mesh(cloudGeo,cloudMat);cloudMesh.frustumCulled=false;cloudMesh.renderOrder=3;face.mesh.add(cloudMesh);


  const smooth=(a,b,x)=>{const t=Surf.clamp((x-a)/(b-a));return t*t*(3-2*t);};
  const update=(r,time)=>{
    const sea=r.sea;
    shader.uniforms.time.value=time;
    shader.uniforms.rider.value.set(r.x,r.y,-r.z);
    shader.uniforms.travel.value=r.vx/Math.max(4,r.speed);
    shader.uniforms.wake.value=r.air||r.crash?0:1;
    const {pos,s,flowUV,nx,nz}=face;
    const start=r.z-(r.wide?27:12);
    spray.length=0;sections.length=0;
    for(let j=0;j<nz;j++){
      const v=j/(nz-1),z=start+v*(r.wide?68:41)+v**6*150;
      const section=makePlungingSection(sea,z,time),{l,cx,h,alpha,front,top,wedge}=section;
      sections.push({z,front,top,alpha,cx});
      const centralLo=Math.max(-112,Math.min(5,cx-6.5));
      const centralHi=Math.min(14.7,Math.max(centralLo+2,cx+10.0));
      const rear=smooth(5,18,sea.time*9.36-z+2);
      for(let i=0;i<nx;i++){
        const u=i/(nx-1),k=j*nx+i;
        let x;
        if(u<.24)x=-140+(centralLo+140)*(1-(1-u/.24)**2.1);
        else if(u<.86){
          const a=(u-.24)/.62;
          const knots=[centralLo,Math.max(centralLo,Math.min(centralHi,cx-2.65)),Math.max(centralLo,Math.min(centralHi,cx-.60)),Math.max(centralLo,Math.min(centralHi,cx+.63)),Math.max(centralLo,Math.min(centralHi,cx+1.65)),centralHi];
          const v=a*5,i=Math.min(4,Math.floor(v)),f=v-i;
          // Allocate fixed cross-section resolution to the turn and the
          // returning underside instead of stretching triangles down the crest.
          x=knots[i]+(knots[i+1]-knots[i])*f;
        }
        else x=centralHi+(15-centralHi)*(u-.86)/.14;
        const q=x-cx,base=sea.height(x,z),p=section.point(q,base);
        const spilling=Math.max(alpha,smooth(-11,-4,cx)*l.b*.62)*(1-smooth(10,14,cx));
        const lipBand=Math.exp(-(((q-.63)/.25)**2))*spilling;
        const roller=spilling*(rear+.37*wedge+.77*l.closeout)*Math.exp(-(((q-section.R-1.4)/2.15)**2))*smooth(section.R-.55,section.R+.25,q);
        const impactX=section.R+.45;
        const jet=alpha*smooth(.25,.88,section.plunge+.24*wedge);
        const impactShape=Math.exp(-(((q-impactX)/1.52)**2))*smooth(section.R-.18,section.R+.48,q);
        const spread=smooth(section.R-.3,section.R+.8,q)*(1-smooth(section.R+3.6,section.R+8.6,q));
        const flatImpact=jet*(1.15*impactShape+.68*spread);
        const physical=sea.at(sea.foam,x,z)*(1-.98*alpha*smooth(-2.8,-1.1,q)*(1-smooth(section.R+.10,section.R+1.5,q))),sideH=sea.at(sea.side.h,x,z);
        const reflected=sea.at(sea.side.u,x,z)<-.38;
        const crossFoam=reflected?smooth(.52,1.16,sideH)*.43:0;
        const foam=Math.min(1.6,physical*1.05+lipBand*1.10+roller*.90+flatImpact*1.45+crossFoam+l.endFoam*1.55*Math.max(Math.exp(-(((q-3.8)/6.4)**2)),.63*smooth(-35,-18,x)));
        const glass=1-alpha*.70*Math.exp(-((q/2)**2));
        const chop=glass*(.022*Math.sin(x*3.1+z*1.4-time*4.1)+.014*Math.sin(z*4.4-time*5+x));
        // Lip impact displaces aerated water into a low, lumpy shoreward roller.
        const lump=.52+.19*Math.sin(z*1.8+q*2.2-time*5.1)+.12*Math.sin(z*4.1-q*3.2+time*7.4)+.07*Math.cos(z*7+q*4-time*9);
        const heave=roller*.10*Math.sin(z*5.4+q*7-time*8)+jet*(impactShape*(.15+.50*lump)+spread*.09*lump);
        pos.setXYZ(k,p.x,p.y+chop+heave,-z);
        s.setXY(k,foam,alpha*Math.exp(-(((q-.3)/1.5)**2)));
        flowUV.setXY(k,x,z);
      }
      if(z<r.z+38&&z>r.z-13&&alpha>.34){
        for(const q of [.43,.63,.83]){
          const p=section.point(q,sea.height(cx+q,z));spray.push([p.x,p.y,-z,alpha,q]);
        }
      }
      if(alpha>.30&&z<r.z+35&&z>r.z-13){
        const jet=alpha*smooth(.25,.88,section.plunge+.24*wedge);
        if(jet>.16)for(const dx of [.3,.85,1.6]){
          const x=cx+section.R+dx;
          spray.push([x,sea.height(x,z)+.16,-z,jet,2.4]);
          spray.push([x,sea.height(x,z)+.26,-z,jet,2.6]);
        }
      }
      if(l.endFoam>.40&&z<r.z+45&&z>r.z-12){
        for(const q of [2,4.5,7]){const x=cx+q;spray.push([x,sea.height(x,z)+.15,-z,l.endFoam,1.2]);}
      }
    }
    // Place the sheet down the actual curled lip, ending exactly at the
    // whitewater band. Stagger strands along the peeling axis.
    jetMat.uniforms.time.value=time;
    for(let j=0;j<jetRows;j++){
      const z=r.z-12+j/(jetRows-1)*50,section=makePlungingSection(sea,z,time);
      const {cx,R,alpha,wedge,l}=section,tip=section.point(.63,sea.height(cx+.63,z));
      const hitX=cx+R+.85,hitY=sea.height(hitX,z)+.12;
      const strength=alpha*smooth(.32,.88,section.plunge+.24*wedge)*smooth(.32,1.35,tip.y-hitY);
      const flicker=.74+.26*Math.sin(z*2.3-time*4.2);
      // Dense confluence of aerated water in the pressure zone where the
      // jet reaches the flat. Phase each lobe independently, so it swells,
      // rises, expands and falls away; the leading mouth stays transparent.
      const mass=smooth(.10,.63,strength);
      for(let i=0;i<cloudPerRow;i++){
        const k=j*cloudPerRow+i,seed=Math.sin((Math.floor(z*3.2)+31)*17.31+i*19.17)*.5+.5;
        const phase=((time*(.65+seed*.40)+i*.618+z*.177)%1+1)%1;
        const lift=Math.sin(Math.PI*phase);
        const power=mass*(.65+.35*flicker);
        const tier=i%3; // contiguous white core, rising burst, diffuse mist
        const dx=.08+seed*.44+phase*(.24+tier*.36+seed*.52);
        const x=hitX+dx+(i%4-1.5)*.18;
        const y=sea.height(x,z)+.08+power*(.17+tier*.32+(.22+tier*.53)*lift*(.64+.36*seed));
        const radius=(.34+.23*seed+.17*phase)*(.56+.66*power)*(tier===2?.85:1);
        const opacity=power*(tier===0?1.00:tier===1?.85:.55)*(.81+.19*lift)*smooth(.022,.11,phase)*(1-smooth(.85,1,phase));
        cloudCenter.setXYZ(k,x,y,-z+(seed-.5)*.58);
        cloudStyle.setXYZW(k,radius,radius*(.74+.40*seed),opacity,seed);
      }

      for(let i=0;i<jetCols;i++){
        const t=i/(jetCols-1),index=j*jetCols+i,
          y=tip.y+(hitY-tip.y)*t,
          x=tip.x+(hitX-tip.x)*t+.14*Math.sin(z*7.2+t*8-time*10)*Math.sin(t*Math.PI);
        jetPos.setXYZ(index,x,y,-z+.06*Math.sin(z*6.4+t*8));
        jetData.setXY(index,strength*flicker,t);
      }
    }
    jetPos.needsUpdate=jetData.needsUpdate=cloudCenter.needsUpdate=cloudStyle.needsUpdate=true;
    face.refresh();
    return spray;
  };
  // Query the same triangulated surface used for drawing. Only visit the
  // z rows touched by the line segment, culling each cell by its bounds.
  const ray=new THREE.Ray(), A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),D=new THREE.Vector3(),hit=new THREE.Vector3();
  update.rayBlocked=(from,to,allHits)=>{
    const dir=to.clone().sub(from),len=dir.length();
    if(len<.01)return false;
    ray.origin.copy(from);ray.direction.copy(dir).normalize();
    const {pos,nx,nz}=face;
    const loZ=Math.min(from.z,to.z),hiZ=Math.max(from.z,to.z);
    for(let j=0;j<nz-1;j++){
      const z0=pos.getZ(j*nx),z1=pos.getZ((j+1)*nx);
      if(Math.max(z0,z1)<loZ||Math.min(z0,z1)>hiZ)continue;
      const t0=Math.abs(dir.z)>.0001?Surf.clamp((z0-from.z)/dir.z):0;
      const t1=Math.abs(dir.z)>.0001?Surf.clamp((z1-from.z)/dir.z):1;
      const x0=from.x+dir.x*t0,x1=from.x+dir.x*t1;
      const y0=from.y+dir.y*t0,y1=from.y+dir.y*t1;
      const xmin=Math.min(x0,x1)-.018,xmax=Math.max(x0,x1)+.018;
      const ymin=Math.min(y0,y1)-.018,ymax=Math.max(y0,y1)+.018;
      for(let i=0;i<nx-1;i++){
        const k=j*nx+i,m=k+nx;
        const ax=pos.getX(k),bx=pos.getX(k+1),cx=pos.getX(m),dx=pos.getX(m+1);
        if(Math.max(ax,bx,cx,dx)<xmin||Math.min(ax,bx,cx,dx)>xmax)continue;
        const ay=pos.getY(k),by=pos.getY(k+1),cy=pos.getY(m),dy=pos.getY(m+1);
        if(Math.max(ay,by,cy,dy)<ymin||Math.min(ay,by,cy,dy)>ymax)continue;
        A.set(ax,ay,z0);B.set(bx,by,z0);C.set(cx,cy,z1);D.set(dx,dy,z1);
        if(ray.intersectTriangle(A,B,C,false,hit)&&from.distanceTo(hit)<len-.055){
          if(!allHits)return true;allHits.push(hit.y);
        }
        if(ray.intersectTriangle(C,B,D,false,hit)&&from.distanceTo(hit)<len-.055){
          if(!allHits)return true;allHits.push(hit.y);
        }
      }
    }
    return false;
  };
  update.shelfAt=z=>{
    let i=0;while(i<sections.length-2&&sections[i+1].z<z)i++;
    const a=sections[i],b=sections[i+1]||a;
    return {front:Math.max(a.front,b.front),top:Math.max(a.top,b.top),alpha:Math.max(a.alpha,b.alpha)};
  };
  update.dry=p=>{
    // A barrel is an air pocket underneath two surfaces (underside and
    // outer roof). Count vertical intersections, not simply 'roof overhead':
    // odd = submerged, even = air. Deduplicate triangle-edge hits.
    for(const dx of [-.12,0,.12]){
      const q=p.clone();q.x+=dx;q.y-=.14;
      const hits=[];update.rayBlocked(q,q.clone().add(new THREE.Vector3(0,25,0)),hits);
      hits.sort((a,b)=>a-b);let crossings=0,last=-Infinity;
      for(const y of hits)if(y-last>.014){crossings++;last=y;}
      if(crossings%2)return false;
    }
    return true;
  };
  update.keepVisible=()=>{};
  return update;
}
