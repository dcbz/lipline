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
      varying float opacity,elongation,sparkle,mist;varying vec2 axis;
      float hash(float n){return fract(sin(n*127.1+13.7)*43758.5453);}
      void main(){
        float id=particle.x+.5;
        float life=.43+.76*particle.z;
        float cycle=floor((time+particle.y*life)/life);
        float born=cycle*life-particle.y*life,age=time-born;
        float tick=floor(born*24.);
        float row=(mod(tick,32.)+.5)/32.;
        vec4 em=texture2D(historyMap,vec2(id/512.,row));
        vec4 meta=texture2D(historyMap,vec2((id+256.)/512.,row));
        if(born<originTime||em.w<.05||age<0.){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;opacity=0.;axis=vec2(0.,1.);elongation=1.;sparkle=0.;mist=0.;return;}
        float a=hash(particle.w*533.+cycle*1.27+id*.34);
        float b=hash(particle.y*457.+cycle*.83+id*.17);
        float c=hash(particle.z*317.+cycle*.45+id*.71);
        float impact=step(2.,meta.x),fall=step(.45,meta.x)*(1.-step(1.01,meta.x))*step(.35,c);
        float power=clamp(em.w,0.,1.3);
        float rad=mix(.0024,.020,pow(a,2.8))*(.8+.35*power);
        // A small subset of the *measured* energetic impact emitters
        // produce turbulent airborne mist, not a solid painted wall.
        mist=mistGain*impact*step(.64,power)*step(.78,a);
        float burst=impact*step(.91,b);
        rad+=burst*.012*c;rad=mix(rad,.055+.13*b*b,mist);
        vec3 v=vec3(.45+b*2.2,mix(.7+c*3.1,3.1+c*4.6,impact)*power,(a-.48)*2.65);
        v.y=mix(v.y,-.85-c*2.1,fall);
        v.x+=impact*(.5+a*1.65);v.y+=mist*(.65+2.0*c);
        v+=impact*vec3(clamp(meta.y,-3.,3.)*.55,max(0.,-meta.z)*.25,clamp(meta.w,-3.,3.)*.45);
        vec3 start=em.xyz+vec3((a-.5)*(.10+impact*.25),.03+c*.14,(b-.5)*(.10+impact*.29));
        float drag=.65+min(3.,.018/max(.003,rad))+mist*2.7;
        float flight=(1.-exp(-drag*age))/drag;
        // Closed form solution of dv/dt=-drag*v+gravity.
        vec3 gravity=vec3(0.,-9.81,0.);
        vec3 world=start+v*flight+gravity*((age-flight)/drag);
        vec3 velocity=v*exp(-drag*age)+gravity*flight;
        vec4 view=modelViewMatrix*vec4(world,1.);
        if(view.z>-.6||world.y<-.8){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;opacity=0.;axis=vec2(0.,1.);elongation=1.;sparkle=0.;mist=0.;return;}
        gl_Position=projectionMatrix*view;
        vec3 mv=mat3(modelViewMatrix)*velocity;
        vec2 motion=mv.xy-mv.z*view.xy/view.z;
        axis=length(motion)>.1?normalize(motion):vec2(0.,1.);
        elongation=1.+min(2.3,length(motion)*.135)*(1.-.75*mist);
        float diameter=rad*pixels/max(.6,-view.z);
        gl_PointSize=clamp(diameter*elongation,1.,mix(13.,22.,mist));
        opacity=smoothstep(.05,.34,power)*smoothstep(.02,.09,age)*(1.-smoothstep(life*.63,life,age))*
          smoothstep(.8,2.7,-view.z)*min(1.,diameter*diameter)*(.68+.24*c);
        opacity*=mix(1.,.20,mist);sparkle=step(.87,b)*(1.-mist);
      }`,
    fragmentShader:`varying float opacity,elongation,sparkle,mist;varying vec2 axis;
      void main(){
        if(opacity<.008)discard;vec2 p=gl_PointCoord-.5;p.y=-p.y;
        vec2 q=vec2(dot(p,vec2(axis.y,-axis.x))*elongation,dot(p,axis));
        float d=length(q),core=mix(1.-smoothstep(.16,.49,d),exp(-d*d*17.)*(1.-smoothstep(.35,.50,d)),mist);
        if(core<.008)discard;
        float light=exp(-dot(q-vec2(-.10,.12),q-vec2(-.10,.12))*28.);
        vec3 c=mix(vec3(.46,.71,.84),vec3(.99,1.06,1.08),.35+.65*light);
        c+=vec3(.34,.26,.12)*sparkle*light;
        gl_FragColor=vec4(pow(c,vec3(2.2)),opacity*core);
      }`});
  const points=new THREE.Points(g,mat);points.frustumCulled=false;points.renderOrder=4;points.name='GPU wave particles';scene.add(points);
  let prev=null,lastTick=-1,originTime=0,clock=0;
  const pack=(tick,crests,impacts,r)=>{
    const offset=(((tick%history)+history)%history)*width*4;
    const nC=112,nI=slots-nC;
    for(let i=0;i<slots;i++){
      const source=i<nC?crests:impacts,n=i<nC?nC:nI,j=i<nC?i:i-nC;
      const t=(j+.5)/n;
      // Stratified coverage in space; emitters are already selected from
      // the actual crest/impact vertices by buildWater.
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
    const crests=[],impacts=[];
    for(const e of edges){
      if(e[3]<.12||!Number.isFinite(e[0]+e[1]+e[2]+e[3]))continue;
      (e[4]>2?impacts:crests).push(e);
    }
    // If frame rate drops, initialize missing slots so a particle never
    // refers to data from an earlier 32-tick ring cycle.
    for(let k=Math.max(lastTick+1,tick-history+1);k<=tick;k++)pack(k,crests,impacts,r);
    lastTick=tick;tex.needsUpdate=true;
  }
  update.points=points;update.history=tex;update.count=count;
  return update;
}
