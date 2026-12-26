// Full-scene, depth-aware daylight post processing. Render into a linear
// color buffer, bloom the emissive highlights at quarter resolution, then
// integrate a low-cost screen-space atmospheric scattering approximation.
// No second world render and no new dependencies; HUD remains HTML.
function buildDaylight(renderer,mobile){
  const gl=renderer.getContext(),webgl2=renderer.capabilities.isWebGL2;
  const hdr=webgl2&&!!gl.getExtension('EXT_color_buffer_float');
  const depth=webgl2||!!gl.getExtension('WEBGL_depth_texture');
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
  const composite=make({source:{value:world.texture},bloom:{value:bloomA.texture},rays:{value:ray.texture},pixel:{value:new THREE.Vector2()},strength:{value:mobile?.26:.31}},`
    uniform sampler2D source,bloom,rays;uniform vec2 pixel;uniform float strength;varying vec2 vUV;
    vec3 srgb(vec3 c){c=max(c,vec3(0.));return mix(c*12.92,1.055*pow(c,vec3(.4166667))-.055,step(vec3(.0031308),c));}
    void main(){
      vec3 c=texture2D(source,vUV).rgb;
      // Restrained edge antialiasing; preserve fine water and cliff detail.
      vec3 n=texture2D(source,vUV+vec2(0.,pixel.y)).rgb,s=texture2D(source,vUV-vec2(0.,pixel.y)).rgb;
      vec3 e=texture2D(source,vUV+vec2(pixel.x,0.)).rgb,w=texture2D(source,vUV-vec2(pixel.x,0.)).rgb;
      vec3 lum=vec3(.299,.587,.114);
      float h=abs(dot(e-w,lum)),v=abs(dot(n-s,lum)),edge=smoothstep(.14,.65,max(h,v));
      c=mix(c,h>v?(e+w)*.5:(n+s)*.5,edge*.16);
      c+=texture2D(bloom,vUV).rgb*strength+texture2D(rays,vUV).rgb;
      // Preserve the existing color grading and roll off only very bright
      // HDR values, avoiding a heavy tone mapping shift in the game.
      c=c/(1.+max(vec3(0.),c-1.)*.48);
      gl_FragColor=vec4(clamp(srgb(c),0.,1.),1.);
    }`);
  const sunDirection=new THREE.Vector3(.62,.34,-.76).normalize(),v=new THREE.Vector3(),forward=new THREE.Vector3();
  const size=new THREE.Vector2();
  let bw=1,bh=1;
  function resize(){
    renderer.getDrawingBufferSize(size);
    const width=Math.max(1,Math.round(size.x)),height=Math.max(1,Math.round(size.y));
    world.setSize(width,height);bw=Math.max(1,Math.ceil(width/(mobile?4:3)));bh=Math.max(1,Math.ceil(height/(mobile?4:3)));
    bloomA.setSize(bw,bh);bloomB.setSize(bw,bh);ray.setSize(Math.max(1,Math.ceil(width/4)),Math.max(1,Math.ceil(height/4)));
    threshold.uniforms.pixel.value.set(1/width,1/height);composite.uniforms.pixel.value.set(1/width,1/height);
    shafts.uniforms.aspect.value=width/height;
  }
  function pass(material,target){quad.material=material;renderer.setRenderTarget(target);renderer.render(screen,ortho);}
  function begin(){renderer.setRenderTarget(world);}
  function finish(camera){
    camera.updateMatrixWorld(true);camera.getWorldDirection(forward);
    v.copy(camera.position).addScaledVector(sunDirection,300).project(camera);
    const visibility=Math.max(0,Math.min(1,(forward.dot(sunDirection)-.19)/.38));
    shafts.uniforms.sunUV.value.set(v.x*.5+.5,v.y*.5+.5);
    shafts.uniforms.sunVisibility.value=Number.isFinite(v.x)&&Number.isFinite(v.y)?visibility:0;
    pass(threshold,bloomA);
    blur.uniforms.source.value=bloomA.texture;blur.uniforms.stepUV.value.set(1.7/bw,0);pass(blur,bloomB);
    blur.uniforms.source.value=bloomB.texture;blur.uniforms.stepUV.value.set(0,1.7/bh);pass(blur,bloomA);
    pass(shafts,ray);pass(composite,null);
  }
  return {resize,begin,finish,hdr,depth};
}
