// Full-scene, depth-aware daylight post processing. Render into a linear
// color buffer, bloom the emissive highlights at quarter resolution, then
// integrate a low-cost screen-space atmospheric scattering approximation.
// No second world render and no new dependencies; HUD remains HTML.
// Small prefiltered sky environment for actual standard PBR materials.
// This is ambient sky/ground radiance, not a second sun or reflection pass.
function makeCoastalEnvironment(renderer){
  const w=128,h=64,data=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const altitude=-Math.cos((y+.5)/h*Math.PI),u=(x+.5)/w*2*Math.PI;
    const horizon=Math.exp(-Math.abs(altitude)*4.1),sky=Math.max(0,altitude);
    const cloud=Math.max(0,Math.sin(u*3.1+altitude*7.2)*Math.cos(u*2.2-altitude*4))*sky*.13;
    const c=altitude>0?[.12+.28*horizon+cloud,.24+.28*horizon+cloud,.40+.26*horizon+cloud]:
      [.115+.20*horizon,.13+.22*horizon,.15+.25*horizon];
    const k=(y*w+x)*4;for(let i=0;i<3;i++)data[k+i]=Math.round(Math.min(1,c[i])*255);data[k+3]=255;
  }
  const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);
  tex.mapping=THREE.EquirectangularReflectionMapping;tex.encoding=THREE.LinearEncoding;
  tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
  const pmrem=new THREE.PMREMGenerator(renderer);
  const target=pmrem.fromEquirectangular(tex);tex.dispose();pmrem.dispose();
  return target;
}
function buildDaylight(renderer,mobile,conservative=false,safe=false){
  const gl=renderer.getContext(),webgl2=renderer.capabilities.isWebGL2;
  const hdr=!conservative&&!safe&&webgl2&&!!gl.getExtension('EXT_color_buffer_float');
  const depth=!safe&&(webgl2||!!gl.getExtension('WEBGL_depth_texture'));
  const opts={type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:true,stencilBuffer:false};
  const world=new THREE.WebGLRenderTarget(1,1,opts);
  world.texture.encoding=THREE.LinearEncoding;
  if(depth){world.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);world.depthTexture.format=THREE.DepthFormat;}
  const bloomA=new THREE.WebGLRenderTarget(1,1,{...opts,depthBuffer:false});
  const bloomB=bloomA.clone();
  const ray=new THREE.WebGLRenderTarget(1,1,{...opts,depthBuffer:false});
  const screen=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial());
  quad.frustumCulled=false;screen.add(quad);
  const vtx='varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const make=(uniforms,fragmentShader)=>new THREE.ShaderMaterial({vertexShader:vtx,fragmentShader,uniforms,depthWrite:false,depthTest:false,toneMapped:false});
  const threshold=make({source:{value:world.texture},pixel:{value:new THREE.Vector2(1,1)}},`
    uniform sampler2D source;uniform vec2 pixel;varying vec2 vUV;
    void main(){
      vec3 c=vec3(0.);
      c+=texture2D(source,vUV+pixel*vec2(-.5,-.5)).rgb;
      c+=texture2D(source,vUV+pixel*vec2(.5,-.5)).rgb;
      c+=texture2D(source,vUV+pixel*vec2(-.5,.5)).rgb;
      c+=texture2D(source,vUV+pixel*vec2(.5,.5)).rgb;c*=.25;
      float l=max(max(c.r,c.g),c.b);
      float knee=smoothstep(.66,1.22,l);
      vec3 b=c*min(2.2,max(0.,l-.67)/(max(.001,l))+.075*knee);
      gl_FragColor=vec4(b,1.);
    }`);
  const blur=make({source:{value:bloomA.texture},stepUV:{value:new THREE.Vector2()}},`
    uniform sampler2D source;uniform vec2 stepUV;varying vec2 vUV;
    void main(){
      vec3 c=texture2D(source,vUV).rgb*.227027;
      c+=(texture2D(source,vUV+stepUV*1.384615).rgb+texture2D(source,vUV-stepUV*1.384615).rgb)*.316216;
      c+=(texture2D(source,vUV+stepUV*3.230769).rgb+texture2D(source,vUV-stepUV*3.230769).rgb)*.070270;
      gl_FragColor=vec4(c,1.);
    }`);
  // A shadowed light-shaft approximation: trace along the apparent sun
  // direction in the depth/scene buffers. Wave/cliff silhouettes occlude
  // illumination, while distant sky and backlit mist scatter warm daylight.
  const shafts=make({source:{value:world.texture},depthMap:{value:world.depthTexture||world.texture},sunUV:{value:new THREE.Vector2()},sunVisibility:{value:0},hasDepth:{value:depth?1:0},aspect:{value:1}},`
    uniform sampler2D source,depthMap;uniform vec2 sunUV;
    uniform float sunVisibility,hasDepth,aspect;varying vec2 vUV;
    void main(){
      vec2 delta=sunUV-vUV;float r=length(delta*vec2(aspect,1.));
      float inCone=exp(-r*r*1.9)*sunVisibility;
      if(inCone<.006){gl_FragColor=vec4(0.,0.,0.,1.);return;}
      float scattered=0.;float sum=0.;
      for(int i=0;i<16;i++){
        float f=(float(i)+.45)/16.;
        vec2 uv=vUV+delta*f*.91;
        float inside=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
        uv=clamp(uv,vec2(.002),vec2(.998));
        float d=texture2D(depthMap,uv).r;
        vec3 c=texture2D(source,uv).rgb;
        float light=smoothstep(.38,1.15,dot(c,vec3(.299,.587,.114)));
        float sky=mix(light,smoothstep(.99982,.999995,d),hasDepth);
        float w=(.4+.6*f)*inside;
        scattered+=sky*(.30+.70*light)*w;sum+=w;
      }
      float d0=texture2D(depthMap,vUV).r;
      // In clear air, even a nearby occluder can have lit mist in front of
      // it, but the bodyboarder should never be bleached into white.
      float path=mix(.86,.32+.68*smoothstep(.980,.9997,d0),hasDepth);
      float beam=inCone*path*scattered/max(1.,sum);
      gl_FragColor=vec4(vec3(1.,.78,.46)*beam*.116,1.);
    }`);
  const composite=make({source:{value:world.texture},bloom:{value:bloomA.texture},rays:{value:ray.texture},pixel:{value:new THREE.Vector2()},strength:{value:mobile?.26:.31},
    depthMap:{value:world.depthTexture||world.texture},hasDepth:{value:depth?1:0},
    inverseVP:{value:new THREE.Matrix4()},previousVP:{value:new THREE.Matrix4()},eyeWorld:{value:new THREE.Vector3()},
    cameraRange:{value:new THREE.Vector2(.035,600)},motionGain:{value:0},sunDir:{value:new THREE.Vector3(.62,.34,-.76).normalize()},maxBlurPx:{value:mobile?4.0:6.0}},`
    uniform sampler2D source,bloom,rays,depthMap;
    uniform vec2 pixel,cameraRange;uniform float strength,hasDepth,motionGain,maxBlurPx;
    uniform mat4 inverseVP,previousVP;uniform vec3 eyeWorld,sunDir;varying vec2 vUV;
    float linearDepth(float z){float n=cameraRange.x,f=cameraRange.y;return n*f/max(n,f-z*(f-n));}
    vec3 unproject(vec2 uv,float z){
      vec4 p=inverseVP*vec4(uv*2.-1.,z*2.-1.,1.);
      return p.xyz/max(.000001,p.w);
    }
    vec3 srgb(vec3 c){c=max(c,vec3(0.));return mix(c*12.92,1.055*pow(c,vec3(.4166667))-.055,step(vec3(.0031308),c));}
    void main(){
      vec3 c=texture2D(source,vUV).rgb;
      float z=texture2D(depthMap,vUV).r;
${conservative||safe?`      if(hasDepth>.5&&z<.99999){
        float dist=linearDepth(z);
        vec3 trans=exp(-vec3(.00115,.00165,.0025)*min(dist,300.));
        c=c*trans+vec3(.54,.73,.91)*(1.-trans);
      }
`:`      if(hasDepth>.5&&z<.99999){
        float dist=linearDepth(z);
        vec3 worldPoint=unproject(vUV,z);
        vec3 ray=normalize(worldPoint-eyeWorld);
        // Motion vectors from the previous camera transform and current
        // depth. A shutter-length blur, not temporal ghosting. Skip
        // near rider/board pixels, protect screen centre and occlusion
        // edges, clamp to a few physical pixels, never blur the HUD.
        float focus=smoothstep(4.2,9.,dist)*smoothstep(.16,.64,length((vUV-.5)*vec2(1.,1.25)));
        if(focus*motionGain>.02){
          vec4 oldClip=previousVP*vec4(worldPoint,1.);
          if(oldClip.w>.03){
            vec2 velocityUV=vUV-(oldClip.xy/oldClip.w*.5+.5);
            vec2 velocityPx=velocityUV/pixel;
            float len=length(velocityPx);
            vec2 stepBlur=velocityUV*min(.40,maxBlurPx/max(.01,len))*focus*motionGain;
            vec3 sum=c*2.;float weight=2.;
            for(int i=1;i<=2;i++){
              float offset=float(i)*.5;
              vec2 q=clamp(vUV-stepBlur*offset,vec2(.001),vec2(.999));
              float d2=linearDepth(texture2D(depthMap,q).r);
              float w=1.-smoothstep(max(.16,dist*.03),max(.35,dist*.075),abs(d2-dist));
              sum+=texture2D(source,q).rgb*w;weight+=w;
            }
            c=sum/weight;
          }
        }
        // Depth-derived aerial perspective. Rayleigh scatter is slightly
        // blue; forward Mie scatter is warmer and strongest towards sun.
        // Height fades the sea-level haze into clearer air aloft.
        float path=length(worldPoint-eyeWorld)*exp(-max(0.,(worldPoint.y+eyeWorld.y)*.5)*.024);
        vec3 extinction=vec3(.00115,.00165,.0025);
        vec3 trans=exp(-extinction*min(path,340.));
        float mu=clamp(dot(ray,sunDir),-1.,1.);
        float rayleigh=.75*(1.+mu*mu);
        float g=.72,mie=(1.-g*g)/pow(max(.065,1.+g*g-2.*g*mu),1.5);
        vec3 airLight=vec3(.43,.62,.82)*rayleigh+vec3(.31,.23,.13)*mie*.12;
        c=c*trans+airLight*(1.-trans);
      }
`}      // Restrained edge antialiasing; preserve fine water and cliff detail.
      vec3 n=texture2D(source,vUV+vec2(0.,pixel.y)).rgb,s=texture2D(source,vUV-vec2(0.,pixel.y)).rgb;
      vec3 e=texture2D(source,vUV+vec2(pixel.x,0.)).rgb,w=texture2D(source,vUV-vec2(pixel.x,0.)).rgb;
      vec3 lum=vec3(.299,.587,.114);
      float h=abs(dot(e-w,lum)),v=abs(dot(n-s,lum)),edge=smoothstep(.14,.65,max(h,v));
      c=mix(c,h>v?(e+w)*.5:(n+s)*.5,edge*.16);
      ${safe?'':'c+=texture2D(bloom,vUV).rgb*strength+texture2D(rays,vUV).rgb;'}
      // Preserve the existing color grading and roll off only very bright
      // HDR values, avoiding a heavy tone mapping shift in the game.
      c=c/(1.+max(vec3(0.),c-1.)*.48);
      gl_FragColor=vec4(clamp(srgb(c),0.,1.),1.);
    }`);
  const sunDirection=new THREE.Vector3(.62,.34,-.76).normalize(),v=new THREE.Vector3(),forward=new THREE.Vector3();
  const size=new THREE.Vector2();
  let bw=1,bh=1,hasHistory=false;
  const vp=new THREE.Matrix4(),inverseVP=new THREE.Matrix4(),priorVP=new THREE.Matrix4();
  const priorPosition=new THREE.Vector3(),priorForward=new THREE.Vector3();
  function resetMotion(){hasHistory=false;composite.uniforms.motionGain.value=0;}
  function resize(){
    resetMotion();renderer.getDrawingBufferSize(size);
    const width=Math.max(1,Math.round(size.x)),height=Math.max(1,Math.round(size.y));
    world.setSize(width,height);bw=Math.max(1,Math.ceil(width/(mobile?4:3)));bh=Math.max(1,Math.ceil(height/(mobile?4:3)));
    if(!safe){bloomA.setSize(bw,bh);bloomB.setSize(bw,bh);ray.setSize(Math.max(1,Math.ceil(width/4)),Math.max(1,Math.ceil(height/4)));}
    threshold.uniforms.pixel.value.set(1/width,1/height);composite.uniforms.pixel.value.set(1/width,1/height);
    shafts.uniforms.aspect.value=width/height;
  }
  function pass(material,target){quad.material=material;renderer.setRenderTarget(target);renderer.render(screen,ortho);}
  function begin(){renderer.setRenderTarget(world);}
  function finish(camera,frame={}){
    camera.updateMatrixWorld(true);camera.getWorldDirection(forward);
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    inverseVP.copy(vp).invert();composite.uniforms.inverseVP.value.copy(inverseVP);
    composite.uniforms.eyeWorld.value.copy(camera.position);composite.uniforms.cameraRange.value.set(camera.near,camera.far);
    composite.uniforms.previousVP.value.copy(priorVP);
    const dt=frame.dt||0,stable=hasHistory&&!frame.reset&&dt>0&&dt<.075&&
      priorPosition.distanceTo(camera.position)<1.45&&priorForward.dot(forward)>.972;
    const speed=Math.max(0,frame.speed||0);
    composite.uniforms.motionGain.value=stable&&depth&&!conservative&&!safe?Math.min(1,Math.max(0,(speed-3)/7)) * Math.min(1,.028/dt):0;
    priorVP.copy(vp);priorPosition.copy(camera.position);priorForward.copy(forward);hasHistory=!frame.reset;
    v.copy(camera.position).addScaledVector(sunDirection,300).project(camera);
    const visibility=Math.max(0,Math.min(1,(forward.dot(sunDirection)-.19)/.38));
    shafts.uniforms.sunUV.value.set(v.x*.5+.5,v.y*.5+.5);
    shafts.uniforms.sunVisibility.value=Number.isFinite(v.x)&&Number.isFinite(v.y)?visibility:0;
    if(safe){pass(composite,null);return;}
    pass(threshold,bloomA);
    blur.uniforms.source.value=bloomA.texture;blur.uniforms.stepUV.value.set(1.7/bw,0);pass(blur,bloomB);
    blur.uniforms.source.value=bloomB.texture;blur.uniforms.stepUV.value.set(0,1.7/bh);pass(blur,bloomA);
    pass(shafts,ray);pass(composite,null);
  }
  return {resize,begin,finish,resetMotion,hdr,depth};
}
