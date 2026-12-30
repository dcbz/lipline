// GPU analytic particle simulation. The CPU only packs a small history
// of crest/impact emitters into a float texture; each particle's birth,
// age, drag/gravity trajectory and projected diameter are evaluated in
// the vertex shader. Older droplets retain the emitter at their birth,
// instead of teleporting with this frame's moving lip.
function buildGPUWaveSpray(scene,mobile){
  const slots=256,history=32,interval=1/24;
  const count=mobile?24576:49152,width=slots*2;
  const data=new Float32Array(width*history*4);
  const tex=new THREE.DataTexture(data,width,history,THREE.RGBAFormat,THREE.FloatType);
  tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.generateMipmaps=false;tex.needsUpdate=true;
  const g=new THREE.BufferGeometry();
  // Static point IDs / birth phase; no per-particle CPU simulation or
  // dynamic position-buffer uploads.
  const dummy=new Float32Array(count*3),randoms=new Float32Array(count*4);
  let seed=73919;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<count;i++)randoms.set([i%slots,rnd(),rnd(),rnd()],i*4);
  g.setAttribute('position',new THREE.BufferAttribute(dummy,3));
  g.setAttribute('particle',new THREE.BufferAttribute(randoms,4));
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{historyMap:{value:tex},time:{value:0},pixels:{value:800},originTime:{value:0},mistGain:{value:0}},
    vertexShader:`
      attribute vec4 particle;uniform sampler2D historyMap;uniform float time,pixels,originTime,mistGain;
      varying float opacity,elongation,sparkle,mist,mistSeed,backlight,lightPath;varying vec2 axis;
      float hash(float n){return fract(sin(n*127.1+13.7)*43758.5453);}
      void main(){
        float id=particle.x+.5;mistSeed=particle.w*37.+particle.y*11.;
        float life=.43+.76*particle.z;
        float cycle=floor((time+particle.y*life)/life);
        float born=cycle*life-particle.y*life,age=time-born;
        float tick=floor(born*24.);
        float row=(mod(tick,32.)+.5)/32.;
        vec4 em=texture2D(historyMap,vec2(id/512.,row));
        vec4 meta=texture2D(historyMap,vec2((id+256.)/512.,row));
        if(born<originTime||em.w<.05||age<0.){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;opacity=0.;axis=vec2(0.,1.);elongation=1.;sparkle=0.;mist=0.;backlight=0.;lightPath=0.;return;}
        float a=hash(particle.w*533.+cycle*1.27+id*.34);
        float b=hash(particle.y*457.+cycle*.83+id*.17);
        float c=hash(particle.z*317.+cycle*.45+id*.71);
        float impact=step(2.,meta.x),wall=step(1.20,meta.x)*(1.-step(1.55,meta.x)),resolved=step(1.55,meta.x)*(1.-step(1.95,meta.x));
        float fall=step(.45,meta.x)*(1.-step(1.01,meta.x))*step(.35,c);
        float power=clamp(em.w,0.,1.3);
        float rad=mix(.0024,.020,pow(a,2.8))*(.8+.35*power);
        // A small subset of the *measured* energetic impact emitters
        // produce turbulent airborne mist, not a solid painted wall.
        mist=mistGain*impact*step(.37,power)*step(.58,a);
        float burst=impact*step(.78,b);
        rad+=burst*.019*c;rad=mix(rad,.14+.28*b*b,mist);
        vec3 v=vec3(.45+b*2.2,mix(.7+c*3.1,3.5+c*5.2,impact)*power,(a-.48)*2.65);
        v.y=mix(v.y,-.85-c*2.1,fall);
        v.x+=impact*(.5+a*1.65);v.y+=mist*(1.2+2.5*c)*power;
        v+=impact*vec3(clamp(meta.y,-3.,3.)*.55,min(4.5,abs(meta.z))*.65,clamp(meta.w,-3.,3.)*.45);
        v=mix(v,vec3(clamp(meta.y,-5.,5.)*.55,.6+c*1.7,max(-4.,min(4.,meta.w))*.65),wall*.82);
        v=mix(v,vec3(clamp(meta.y,-5.,5.)*.4,.3+c*1.8,clamp(meta.w,-4.,4.)*.45),resolved*.76);
        vec3 start=em.xyz+vec3((a-.5)*(.10+impact*.25),.03+c*.14,(b-.5)*(.10+impact*.29));
        float drag=.65+min(3.,.018/max(.003,rad))+mist*2.0;
        float flight=(1.-exp(-drag*age))/drag;
        // Closed form solution of dv/dt=-drag*v+gravity.
        vec3 gravity=vec3(0.,-9.81*(1.-.64*mist),0.); // net gravity plus turbulent air lift on mist
        vec3 world=start+v*flight+gravity*((age-flight)/drag);
        world+=mist*vec3(sin(age*6.+id)*.13,sin(age*4.+cycle)*.10,cos(age*5.+id)*.14)*age;
        vec3 velocity=v*exp(-drag*age)+gravity*flight;
        // The same solar vector as the sky/wave, forward Mie scattering
        // brightens fine airborne spray seen against the sun.
        vec3 toEye=normalize(cameraPosition-world);
        float mu=dot(toEye,-normalize(vec3(.62,.34,-.76)));
        float g=.55;
        backlight=clamp((1.-g*g)/pow(max(.10,1.+g*g-2.*g*mu),1.5)*.34,0.,1.35);
        lightPath=length(cameraPosition-world);
        vec4 view=modelViewMatrix*vec4(world,1.);
        if(view.z>-.6||world.y<(mistGain>.5?em.y-mix(3.5,1.1,impact):-.8)){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;opacity=0.;axis=vec2(0.,1.);elongation=1.;sparkle=0.;mist=0.;backlight=0.;lightPath=0.;return;}
        gl_Position=projectionMatrix*view;
        vec3 mv=mat3(modelViewMatrix)*velocity;
        vec2 motion=mv.xy-mv.z*view.xy/view.z;
        axis=length(motion)>.1?normalize(motion):vec2(0.,1.);
        elongation=1.+min(2.65,length(motion)*.18)*(1.-.65*mist);
        float diameter=rad*pixels/max(.6,-view.z);
        gl_PointSize=clamp(diameter*elongation,1.,mix(13.,${mobile?'40.':'58.'},mist));
        opacity=smoothstep(.05,.34,power)*smoothstep(.02,.09,age)*(1.-smoothstep(life*.63,life,age))*
          smoothstep(.8,2.7,-view.z)*min(1.,diameter*diameter)*(.68+.24*c);
        opacity*=mix(1.+.20*burst,.31*(1.-smoothstep(.22,.76,age)),mist);sparkle=step(.87,b)*(1.-mist);
      }`,
    fragmentShader:`varying float opacity,elongation,sparkle,mist,mistSeed,backlight,lightPath;varying vec2 axis;
      float salt(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float cloud(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(salt(i),salt(i+vec2(1,0)),f.x),mix(salt(i+vec2(0,1)),salt(i+1.),f.x),f.y);}
      void main(){
        if(opacity<.008)discard;vec2 p=gl_PointCoord-.5;p.y=-p.y;
        vec2 q=vec2(dot(p,vec2(axis.y,-axis.x))*elongation,dot(p,axis));
        float d=length(q),core=1.-smoothstep(.16,.49,d);
        if(mist>.5){
          // Irregular aerated clumps overlap in the physical impact cloud;
          // do not draw round opaque snowflakes or a fixed white wall.
          float n=cloud(q*7.+mistSeed),m=cloud(q*17.+mistSeed*1.7);
          float rag=d+(n-.5)*.13;
          core=(1.-smoothstep(.16,.49,rag))*(.38+.62*smoothstep(.17,.78,n*.7+m*.3));
        }
        if(core<.008)discard;
        float light=exp(-dot(q-vec2(-.10,.12),q-vec2(-.10,.12))*28.);
        // Translucent cool droplet body, warmer specular rim and
        // optically thin, forward-scattering fine mist. Avoid white discs.
        float rim=exp(-pow((d-.31)*12.,2.))*light;
        vec3 c=mix(vec3(.49,.69,.79),vec3(.91,.98,1.02),.24+.67*light);
        c+=vec3(.34,.26,.12)*(sparkle*light+.38*rim);
        c=mix(c,vec3(.84,.90,.93)*(.80+.20*light)+vec3(.17,.12,.07)*backlight,mist*.82);
        c+=vec3(.15,.13,.09)*backlight*(.45+.55*light);
        c=mix(c,vec3(.72,.82,.88),1.-exp(-lightPath*.0035));
        gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),opacity*core*(.88+.12*backlight));
      }`});
  const points=new THREE.Points(g,mat);points.frustumCulled=false;points.renderOrder=4;points.name='GPU wave particles';scene.add(points);
  let prev=null,lastTick=-1,originTime=0,clock=0;
  const pack=(tick,crests,impacts,secondary,r)=>{
    const offset=(((tick%history)+history)%history)*width*4;
    const nC=112,nI=slots-nC;
    // Long recorded waves can have hundreds of impact sources far from
    // the ride. Spend most of the fixed GPU budget on real emitters in
    // the camera's neighbourhood, keeping some distant crest coverage.
    const local=r.sea?.data?.swell==='aframe'&&Number.isFinite(r.x+r.z);
    const near=e=>Math.abs(e[0]-r.x)<15&&-e[2]>r.z-9&&-e[2]<r.z+21;
    const nearC=local?crests.filter(near):[],nearI=local?impacts.filter(near):[],nearS=local?secondary.filter(near):[];
    for(let i=0;i<slots;i++){
      const secondarySlots=secondary.length?Math.min(24,nC):0;
      const useSecondary=i<nC&&i>=nC-secondarySlots;
      const all=useSecondary?secondary:i<nC?crests:impacts;
      const n=useSecondary?secondarySlots:i<nC?nC-secondarySlots:nI;
      const j=useSecondary?i-(nC-secondarySlots):i<nC?i:i-nC;
      const nearby=useSecondary?nearS:i<nC?nearC:nearI,nearSlots=nearby.length?Math.floor(n*(i<nC?.62:.78)):0;
      const useNear=j<nearSlots,source=useNear?nearby:all;
      const t=useNear?(j+.5)/nearSlots:(j-nearSlots+.5)/Math.max(1,n-nearSlots);
      // Stratify within actual emitters; no generated impact positions.
      const e=source.length?source[Math.min(source.length-1,Math.floor(t*source.length))]:null;
      const k=offset+i*4,m=offset+(slots+i)*4;
      if(e){data[k]=e[0];data[k+1]=e[1];data[k+2]=e[2];data[k+3]=e[3];data[m]=e[4];data[m+1]=e[5]||0;data[m+2]=e[6]||0;data[m+3]=e[7]||0;}
      else{data[k]=data[k+1]=data[k+2]=data[k+3]=data[m]=data[m+1]=data[m+2]=data[m+3]=0;}
    }
  };
  function update(r,dt,edges,pixels){
    clock+=Math.min(.25,Math.max(0,dt));
    const tick=Math.floor(clock/interval);
    if(prev!==r){prev=r;data.fill(0);lastTick=tick-1;originTime=clock;tex.needsUpdate=true;}
    mat.uniforms.mistGain.value=r.sea?.data?.swell==="aframe"?1:0;mat.uniforms.pixels.value=pixels;mat.uniforms.time.value=clock;mat.uniforms.originTime.value=originTime;
    if(tick===lastTick)return;
    const crests=[],impacts=[],secondary=[];
    for(const e of edges){
      if(e[3]<.12||!Number.isFinite(e[0]+e[1]+e[2]+e[3]))continue;
      (e[4]>2?impacts:e[4]>=1.2&&e[4]<1.95?secondary:crests).push(e);
    }
    // If frame rate drops, initialize missing slots so a particle never
    // refers to data from an earlier 32-tick ring cycle.
    for(let k=Math.max(lastTick+1,tick-history+1);k<=tick;k++)pack(k,crests,impacts,secondary,r);
    lastTick=tick;tex.needsUpdate=true;
  }
  update.points=points;update.history=tex;update.count=count;
  return update;
}
