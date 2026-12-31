// The art pass uses rest-space coordinates, not world-space noise: stitches,
// fabric grain and skin detail stay attached to the actual deforming mesh.
// Each material supplies base color, roughness and a derivative-filtered
// micro-height field to Three's standard PBR lighting path.
function riderSurface(mat,kind){
  mat.customProgramCacheKey=()=> 'lipline-production-rider-1:'+kind;
  const seaShade={value:0};mat.userData.seaShade=seaShade;mat.envMapIntensity=kind==='slick'?.80:kind==='human'?.38:.53;
  const skinReady={value:0},skinSampler={value:null};
  if(kind==='human'){
    mat.userData.skinReady=skinReady;
    skinSampler.value=new THREE.DataTexture(new Uint8Array([150,113,90,255]),1,1,THREE.RGBAFormat);
    skinSampler.value.needsUpdate=true;
    // Async optional atlas: riding never waits for a character texture.
    if(typeof document!=='undefined')new THREE.TextureLoader().load('textures/rider-skin.webp',
      tex=>{tex.encoding=THREE.LinearEncoding;tex.anisotropy=4;skinSampler.value.dispose();skinSampler.value=tex;skinReady.value=1;},undefined,
      ()=>{ /* Keep the procedural skin if the connection is slow or offline. */ });
  }
  mat.onBeforeCompile=shader=>{
    shader.uniforms.seaShade=seaShade;
    if(kind==='human'){shader.uniforms.riderSkin=skinSampler;shader.uniforms.riderSkinReady=skinReady;}
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRiderRest;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvRiderRest=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vRiderRest;uniform float seaShade;
      float grSin(float phase){
        // Suppress detail when its wavelength falls below a pixel.
        return sin(phase)*(1.-smoothstep(.65,3.0,fwidth(phase)));
      }
      float grLine(float d,float width){
        float aa=max(fwidth(d),.0006);
        return 1.-smoothstep(width-aa,width+aa,abs(d));
      }
      float grHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float grNoise(vec3 p){
        vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        float value=mix(mix(mix(grHash(i),grHash(i+vec3(1,0,0)),f.x),mix(grHash(i+vec3(0,1,0)),grHash(i+vec3(1,1,0)),f.x),f.y),
        mix(mix(grHash(i+vec3(0,0,1)),grHash(i+vec3(1,0,1)),f.x),mix(grHash(i+vec3(0,1,1)),grHash(i+vec3(1,1,1)),f.x),f.y),f.z);
        return mix(value,.5,smoothstep(.45,1.65,length(fwidth(p))));
      }
      vec3 grBump(vec3 positionV,vec3 n,float h){
        vec3 dx=dFdx(positionV),dy=dFdy(positionV);
        vec3 r1=cross(dy,n),r2=cross(n,dx);
        float det=dot(dx,r1);
        vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
        return normalize(max(abs(det),1e-8)*n-grad);
      }
      float gearHeight=0.,gearRough=.5;
    `);
    if(kind==='human'){
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 faceMaterial;varying vec2 vRiderUV;varying vec3 vFaceMaterial;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvRiderUV=uv;vFaceMaterial=faceMaterial;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vRiderUV;varying vec3 vFaceMaterial;uniform sampler2D riderSkin;uniform float riderSkinReady;');
    }
    let surface='';
    if(kind==='human')surface=`
      vec3 p=vRiderRest;
      vec3 c=diffuseColor.rgb;
      // Explicit anatomical labels, independent of the color of the skin or eyes.
      float headMask=smoothstep(.05,.65,vFaceMaterial.r);
      float hairMask=smoothstep(.35,.68,vFaceMaterial.g);
      float suitMask=(1.-smoothstep(.22,.50,c.r))*(1.-hairMask)*(1.-headMask);
      // The athletic model has an exposed torso, opaque tailored boardshorts
      // and fitted fin socks. Rest-space cuts and piping follow the mesh.
      float armU=(abs(p.x)-.197)*.68-(p.z-.275)*.73;
      float sock=smoothstep(.99,1.045,-p.z);
      float shortsArea=(1.-smoothstep(.25,.30,abs(p.x)))*smoothstep(-.65,-.51,p.z)*(1.-smoothstep(-.09,-.065,p.z));
      float shortCut=smoothstep(-.53,-.505,p.z)*(1.-smoothstep(-.097,-.089,p.z));
      suitMask=max(sock,max(suitMask,shortsArea*shortCut));
      float skinMask=(1.-suitMask)*(1.-hairMask);
      float back=smoothstep(.17,.28,p.y);
      float waist=grLine(p.z+.104+.027*abs(p.x),.009);
      float hem=grLine(p.z+.489-.07*abs(p.x),.006);
      float outer=grLine(abs(p.x)-(.145+.095*smoothstep(-.49,-.15,p.z)),.0045);
      float inseam=grLine(abs(p.x)-.042,.0028);
      float seamAll=max(max(waist,hem),max(outer,inseam))*suitMask;
      float stitches=step(.38,grSin(p.z*880.+p.x*620.))*seamAll;
      float fabric=grSin(p.x*1550.+p.z*490.)*grSin(p.z*1550.-p.y*690.);
      float grain=grNoise(p*195.);
      float folds=grSin(p.z*85.+p.x*47.+4.*grNoise(p*15.));
      float neopreneFold=folds*(.28+.72*grNoise(p*24.));
      float pipe=max(hem,outer)*.78;
      vec3 cloth=vec3(.018,.030,.048)*(.82+.23*grain+.08*fabric+.14*neopreneFold);
      cloth=mix(cloth,vec3(.009,.013,.016)*(.88+.17*grain),sock);
      cloth=mix(cloth,vec3(.045,.095,.10),waist*.82);
      cloth=mix(cloth,vec3(.24,.32,.32),pipe*.74);
      cloth=mix(cloth,vec3(.10,.14,.15),stitches*.36);
      float zipper=0.;
      // Warm sun-exposed skin, small freckles, and damp highlights.
      float mottle=grNoise(p*36.),pores=grNoise(p*530.);
      // Broad, sun-warmed regional variation plus fine pigment, not a
      // uniformly orange plastic shell. Chest/back receive the most sun.
      float tan=back*smoothstep(-.50,.04,p.z)*(1.-smoothstep(.38,.52,p.z));
      float warmth=grNoise(p*8.+vec3(2.7,0.,1.4));
      vec3 skin=mix(vec3(.345,.195,.133),vec3(.42,.248,.160),tan)*(.90+.15*warmth);
      vec3 photo=pow(max(texture2D(riderSkin,vRiderUV).rgb,vec3(.001)),vec3(2.2));
      skin=mix(skin,photo*vec3(.96,.90,.84),riderSkinReady*.84);
      float blush=exp(-pow((abs(p.x)-.38)/.065,2.)-pow((p.z-.075)/.09,2.));
      skin=mix(skin,skin*vec3(1.09,.87,.86),blush*.65);
      // Very low-frequency anatomical occlusion makes the existing
      // sculpted lumbar groove and shoulder blades read under wet light.
      float trunk=back*(1.-smoothstep(.20,.265,abs(p.x)))*smoothstep(-.10,.03,p.z)*(1.-smoothstep(.30,.42,p.z));
      float spine=exp(-p.x*p.x/.0012)*trunk;
      float scap=exp(-pow((abs(p.x)-.108)/.042,2.)-pow((p.z-.175)/.11,2.))*trunk;
      skin*=1.-.12*spine+.08*scap;
      float cuff=smoothstep(.21,.25,abs(p.x))*smoothstep(.025,.04,armU)*(1.-smoothstep(.089,.108,armU))*step(0.,p.x);
      skin=mix(skin,vec3(.009,.014,.016),cuff*.98);
      float eyeMask=smoothstep(.3,.75,vFaceMaterial.b);
      // The eyeballs have their own semantic label and a centered iris in
      // the front plane. Skin and scalp never inherit their dark pigment.
      float irisRadius=length(vec2(abs(p.x)-.03083,p.z-.55535));
      float iris=1.-smoothstep(.0054,.0062,irisRadius);
      float pupil=1.-smoothstep(.0023,.0030,irisRadius);
      vec3 irisColor=mix(vec3(.085,.052,.028),vec3(.18,.105,.051),grNoise(p*1250.));
      vec3 eyeColor=mix(mix(vec3(.64,.60,.54),irisColor,iris),vec3(.008,.006,.004),pupil);
      // Narrow organic brows above the eye socket, not a broad dark face mask.
      float browU=clamp((abs(p.x)-.014)/.044,0.,1.);
      float browArc=.578+.006*sin(3.14159*browU)-.003*browU;
      float brow=(1.-smoothstep(.0014,.0036,abs(p.z-browArc)))*
        smoothstep(.013,.019,abs(p.x))*(1.-smoothstep(.052,.059,abs(p.x)))*
        (1.-smoothstep(.096,.112,p.y))*headMask*(1.-hairMask)*(1.-eyeMask);
      skin=mix(skin,vec3(.095,.054,.031),brow*(.50+.18*grNoise(p*400.)));
      skin=mix(skin,eyeColor,eyeMask);
      skin*=.86+.20*mottle+.07*pores;
      skin=mix(skin,skin*vec3(1.02,.82,.72),.22*smoothstep(.58,.85,mottle));
      float droplet=pow(max(0.,grNoise(p*235.)),7.);
      float darkHair=grSin(p.x*300.+p.z*170.+9.*grNoise(p*31.));
      float fineHair=grSin(p.x*1120.+p.z*490.+4.*grNoise(p*53.));
      vec3 hair=vec3(.053,.028,.013)*(.67+.22*darkHair+.15*fineHair+.28*grain);
      diffuseColor.rgb=mix(mix(skin,cloth,suitMask),hair,hairMask);
      gearRough=mix(mix(.49+.14*mottle-.26*droplet-.10*seaShade,.56+.12*grain-.06*neopreneFold-.06*seaShade,suitMask),.34+.13*grain,hairMask);
      gearHeight=skinMask*(pores*.00011+droplet*.00065+.0008*scap-.00055*spine+cuff*.0015)+suitMask*(fabric*.00013+neopreneFold*.00055+seamAll*.0011+zipper*.001)+hairMask*(darkHair*.0008+fineHair*.00014);
    `;
    else if(kind==='rash')surface=`
      vec3 p=vRiderRest;
      // Tailored short-sleeve performance top: a curved side panel,
      // rubberized collar, welded shoulder seam and narrow reinforced hem.
      float panelEdge=.105+.052*smoothstep(-.06,.29,p.z);
      float panel=smoothstep(panelEdge-.012,panelEdge+.007,abs(p.x))*
        (1.-smoothstep(.315,.38,abs(p.x)));
      float grain=grNoise(p*185.);
      float weave=grSin(p.x*650.+p.z*320.)*grSin(p.z*690.-p.y*280.);
      float fold=grSin(p.z*48.+p.x*24.+2.*grNoise(p*13.));
      float arm=(abs(p.x)-.199)*.68+(.28-p.z)*.73;
      float wristSeam=grLine(arm-.154,.0045)*smoothstep(.15,.19,abs(p.x));
      float collar=grLine(p.z-.397,.005);
      float waist=grLine(p.z+.119,.005);
      float sideSeam=grLine(abs(p.x)-panelEdge,.004);
      float seam=max(max(collar,waist),max(wristSeam,sideSeam));
      float stitching=step(.30,grSin(p.x*590.+p.z*780.))*seam;
      vec3 cloth=mix(vec3(.018,.026,.035),vec3(.009,.155,.171),panel*.95);
      cloth*=.83+.21*grain+.048*weave+.095*fold;
      cloth=mix(cloth,vec3(.025,.049,.052),seam*.85);
      cloth+=vec3(.043,.09,.09)*stitching;
      diffuseColor.rgb=cloth;
      gearRough=.48+.12*grain+.055*fold-.08*seaShade;
      gearHeight=.00016*weave+.00042*fold+.0008*seam;
    `;
    else if(kind==='deck')surface=`
      vec3 p=vRiderRest;float foam=grNoise(p*240.),grain=grNoise(p*55.);
      float thumb=grLine(abs(p.x)-.238,.022)*smoothstep(.30,.48,p.z)*(1.-smoothstep(.75,.89,p.z));
      float recess=grLine(abs(p.x)-.267,.006)*smoothstep(-.7,-.52,p.z)*(1.-smoothstep(.66,.84,p.z));
      float channels=grSin(p.z*1080.)*.5+.5;
      diffuseColor.rgb*=.77+.24*grain+.10*foam-.14*thumb-.12*recess;
      // Small original deck mark, away from the rider's contact patch.
      float mark=grLine(p.z-.77,.011)*grLine(p.x,.09)+grLine(p.x,.01)*grLine(p.z-.80,.04);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.035,.045,.052),mark*.85);
      gearRough=.56+.18*foam;gearHeight=foam*.00042-recess*.0017+thumb*channels*.0003;
    `;
    else if(kind==='rail')surface=`
      float grain=grNoise(vRiderRest*210.);diffuseColor.rgb*=.72+.35*grain;
      gearRough=.49+.16*grain;gearHeight=grain*.00038;
    `;
    else if(kind==='slick')surface=`
      vec3 p=vRiderRest;float scratch=grSin(p.x*900.+grNoise(p*21.)*4.)*grNoise(vec3(p.x*75.,p.y*70.,p.z*3.));
      float channel=grLine(abs(p.x)-.21,.014)*smoothstep(-.92,-.72,p.z)*(1.-smoothstep(-.02,.12,p.z));
      diffuseColor.rgb*=.84+.10*scratch-.11*channel;
      gearRough=.22+.10*grNoise(p*44.);gearHeight=scratch*.00008-channel*.001;
    `;
    else if(kind==='fin'||kind==='rubber')surface=`
      vec3 p=vRiderRest;float grain=grNoise(p*350.);
      float ribs=grLine(abs(p.x)-(.023+.18*max(0.,p.z)),.0025);
      diffuseColor.rgb*=.76+.20*grain-.15*ribs;
      gearRough=.57+.16*grain;gearHeight=grain*.00023+ribs*.00065;
    `;
    // Skin-only diffuse transmission approximation under the same
    // world-space sun. Soft grazing red scattering, no painted red rims
    // on shorts, eyes, hair or the leash cuff.
    if(kind==='human')shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      vec3 skinSun=normalize((viewMatrix*vec4(.62,.34,-.76,0.)).xyz);
      vec3 skinEye=normalize(vViewPosition);
      float wrapScatter=pow(clamp(.68-dot(normal,skinSun),0.,1.),2.);
      float forwardScatter=pow(max(0.,dot(skinEye,-skinSun)),3.);
      float thinSkin=(.32+.68*smoothstep(.22,.40,abs(vRiderRest.x)))*skinMask*(1.-eyeMask)*(1.-cuff);
      reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.36,.15,.09)*thinSkin*(.11*wrapScatter+.20*forwardScatter)*(1.-.65*seaShade);
      reflectedLight.directDiffuse*=mix(vec3(1.),vec3(.40,.72,.66),seaShade);
      reflectedLight.directSpecular*=mix(vec3(1.),vec3(.49,.78,.72),seaShade);
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.018,.095,.075)*seaShade;`);
    if(kind==='rash')shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      reflectedLight.directDiffuse*=mix(vec3(1.),vec3(.32,.61,.58),seaShade);
      reflectedLight.directSpecular*=mix(vec3(1.),vec3(.42,.76,.70),seaShade);
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.014,.080,.073)*seaShade;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+surface+'\ndiffuseColor.rgb*=mix(vec3(1.),vec3(.68,.91,.82),seaShade);')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(gearRough,.20,.85);')
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=grBump(-vViewPosition,normal,gearHeight);');
  };
  return mat;
}
// Cut a real, independent skinned garment shell from the licensed body
// topology. Clipping at the neckline, sleeve and hem creates genuine
// edges instead of jagged painted vertex masks. Interpolated joints keep
// the same authoritative 50-bone rig and no extra animation downloads.
function buildRashVest(body){
  const g=body.geometry,P=g.attributes.position,N=g.attributes.normal,I=g.attributes.skinIndex,W=g.attributes.skinWeight;
  const vertices=[],normals=[],joints=[],weights=[],indices=[],cache=new Map();
  function signed(p){
    const x=Math.abs(p.x),z=p.z,along=(x-.199)*.68+(.28-z)*.73;
    const trunk=Math.min(z+.125,.400-z,.247-x);
    const sleeve=Math.min(.164-along,x-.125,z+.035,.399-z);
    return Math.max(trunk,sleeve);
  }
  function original(i){const p=new THREE.Vector3().fromBufferAttribute(P,i),n=new THREE.Vector3().fromBufferAttribute(N,i);return {id:'v'+i,p,n,d:signed(p),j:[I.getX(i),I.getY(i),I.getZ(i),I.getW(i)],w:[W.getX(i),W.getY(i),W.getZ(i),W.getW(i)]};}
  const input=Array.from({length:P.count},(_,i)=>original(i));
  function cut(a,b){
    const t=THREE.MathUtils.clamp(a.d/(a.d-b.d),0,1),m=new Map();
    for(let i=0;i<4;i++){m.set(a.j[i],(m.get(a.j[i])||0)+a.w[i]*(1-t));m.set(b.j[i],(m.get(b.j[i])||0)+b.w[i]*t);}
    const top=[...m].sort((a,b)=>b[1]-a[1]).slice(0,4),total=top.reduce((s,x)=>s+x[1],0)||1;
    while(top.length<4)top.push([0,0]);
    return {id:[a.id,b.id].sort().join(':'),p:a.p.clone().lerp(b.p,t),n:a.n.clone().lerp(b.n,t).normalize(),d:0,j:top.map(x=>x[0]),w:top.map(x=>x[1]/total)};
  }
  function store(v){
    if(cache.has(v.id))return cache.get(v.id);
    const n=v.n.clone().normalize(),p=v.p.clone(),x=Math.abs(p.x);
    // 3–7 mm neoprene/stretch fabric thickness, subtle loose shoulders.
    const edge=1-THREE.MathUtils.smoothstep(Math.abs(v.d),.0,.026);
    const loft=.004+.0025*edge+.0015*Math.exp(-Math.pow((x-.155)/.07,2));
    p.addScaledVector(n,loft);const id=vertices.length/3;vertices.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);
    joints.push(...v.j);weights.push(...v.w);cache.set(v.id,id);return id;
  }
  for(let k=0;k<g.index.count;k+=3){
    const tri=[input[g.index.getX(k)],input[g.index.getX(k+1)],input[g.index.getX(k+2)]],poly=[];
    for(let j=0;j<3;j++){const a=tri[j],b=tri[(j+1)%3];if(a.d>=0)poly.push(a);if((a.d>=0)!==(b.d>=0))poly.push(cut(a,b));}
    if(poly.length>2){const a=store(poly[0]);for(let j=1;j+1<poly.length;j++)indices.push(a,store(poly[j]),store(poly[j+1]));}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));geo.setIndex(indices);
  const material=riderSurface(new THREE.MeshStandardMaterial({color:0xffffff,roughness:.52,metalness:0}),'rash');
  const vest=new THREE.SkinnedMesh(geo,material);vest.name='Tailored skinned neoprene with clipped neckline and sleeves';vest.frustumCulled=false;
  body.parent.add(vest);vest.updateMatrixWorld(true);vest.bind(body.skeleton,body.bindMatrix);return vest;
}

// Authored local-pose curve: pre-extension tuck, opened invert, held
// apex and compact recovery. The board's physics still owns timing.
const INVERT_POSE_KEYS=[
 [0,0,0,0],[.10,.19,.04,.45],[.23,.59,.18,.62],
 [.36,.88,.72,.15],[.50,1,1,0],
 [.67,.77,.56,.21],[.80,.40,.16,.55],[.92,.08,.01,.30],[1,0,0,0]
];
function authoredInvert(p){
  p=THREE.MathUtils.clamp(p,0,1);
  let i=1;while(i<INVERT_POSE_KEYS.length-1&&p>INVERT_POSE_KEYS[i][0])i++;
  const a=INVERT_POSE_KEYS[i-1],b=INVERT_POSE_KEYS[i],u=THREE.MathUtils.smoothstep(p,a[0],b[0]);
  return {extension:THREE.MathUtils.lerp(a[1],b[1],u),scissor:THREE.MathUtils.lerp(a[2],b[2],u),tuck:THREE.MathUtils.lerp(a[3],b[3],u)};
}

// Continuous anatomical skin from CC0 MakeHuman body and game weights.
function buildHumanSkin(parent){
  const data=globalThis.LipHumanAsset;
  if(!data)return null;
  const b64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',lut=new Int16Array(128).fill(-1);
  for(let i=0;i<64;i++)lut[b64.charCodeAt(i)]=i;
  function decode(str,Type){
    const length=(str.length*3>>2)-(str.endsWith('==')?2:str.endsWith('=')?1:0),bytes=new Uint8Array(length);
    let n=0,v=0,k=0;for(let i=0;i<str.length;i++){const c=lut[str.charCodeAt(i)];if(c<0)continue;v=(v<<6)|c;n+=6;if(n>=8){n-=8;bytes[k++]=(v>>n)&255;}}
    return new Type(bytes.buffer);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('faceMaterial',new THREE.BufferAttribute(decode(data.faceMaterial,Uint8Array),3,true));
  geo.setAttribute('position',new THREE.BufferAttribute(decode(data.position,Float32Array),3));
  geo.setAttribute('color',new THREE.BufferAttribute(decode(data.color,Uint8Array),3,true));
  geo.setAttribute('skinIndex',new THREE.BufferAttribute(decode(data.indices,Uint8Array),4));
  geo.setAttribute('skinWeight',new THREE.BufferAttribute(decode(data.weights,Uint8Array),4,true));
  geo.setIndex(new THREE.BufferAttribute(decode(data.index,Uint16Array),1));
  if(data.uv)geo.setAttribute('uv',new THREE.BufferAttribute(decode(data.uv,Float32Array),2));
  if(data.normal)geo.setAttribute('normal',new THREE.BufferAttribute(decode(data.normal,Float32Array),3));else geo.computeVertexNormals();
  const mat=riderSurface(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:0}),'human');
  const mesh=new THREE.SkinnedMesh(geo,mat),rest={},bones=[];
  for(const item of data.boneInfo){
    const bone=new THREE.Bone(),head=new THREE.Vector3(...item.head),tail=new THREE.Vector3(...item.tail);
    bone.name=item.name;bone.position.copy(head);mesh.add(bone);bones.push(bone);
    rest[item.name]={head,tail,dir:tail.clone().sub(head),bone};
  }
  parent.add(mesh);mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));mesh.frustumCulled=false;
  // A groom of overlapping alpha-cut strand cards, rooted in actual
  // scalp triangles. The underlying scalp carries only a thin root tint.
  // All texture pixels and groom geometry are original and deterministic.
  const scalp=geo.attributes.position,scalpN=geo.attributes.normal;
  const locks=[],lockColors=[],lockIndices=[],lockUV=[],roots=[];
  let seed=98731;
  const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  const V=(...a)=>new THREE.Vector3(...a);
  const rootable=i=>geo.attributes.faceMaterial.getY(i)>.9&&scalp.getZ(i)>.54&&scalp.getY(i)>.074;
  const samples=[];
  for(let k=0;k<geo.index.count;k+=3){
    const ids=[geo.index.getX(k),geo.index.getX(k+1),geo.index.getX(k+2)];
    if(!ids.every(rootable))continue;
    const [a,b,c]=ids.map(i=>new THREE.Vector3().fromBufferAttribute(scalp,i));
    const area=b.clone().sub(a).cross(c.clone().sub(a)).length()*.5;
    if(area<1e-7)continue;
    const n=ids.map(i=>new THREE.Vector3().fromBufferAttribute(scalpN,i));
    for(let j=0;j<Math.max(1,Math.ceil(area/.000055));j++){
      let u=random(),v=random();if(u+v>1){u=1-u;v=1-v;}
      samples.push({p:a.clone().lerp(b,u).addScaledVector(c.clone().sub(a),v),
        n:n[0].clone().lerp(n[1],u).addScaledVector(n[2].clone().sub(n[0]),v).normalize()});
    }
  }
  for(let j=samples.length-1;j>0;j--){const k=Math.floor(random()*(j+1));[samples[j],samples[k]]=[samples[k],samples[j]];}
  const head=rest.head.head;
  for(const {p:start,n} of samples){
    const crown=THREE.MathUtils.smoothstep(start.z,.565,.665);
    const spacing=.009-.001*crown;
    if(roots.some(p=>p.distanceToSquared(start)<spacing*spacing))continue;
    roots.push(start.clone());
    // A side part and a softly spiralling crown, irregular wet clumps
    // sweeping toward the nape. Short sides keep the ears exposed.
    const lateral=start.x+.018;
    const direction=V(.38+.22*Math.sin(start.z*26.+lateral*12.)+(random()-.5)*.10,
      .38+.08*random(),-.92);
    direction.addScaledVector(n,-direction.dot(n)).normalize();
    if(direction.lengthSq()<.1)continue;
    const across=direction.clone().cross(n).normalize();
    const length=(.027+.023*random())*(.50+1.07*crown)+(random()>.91?.012:0);
    const width=.005+.0035*random(),rise=.0015+.0065*crown+.002*random();
    const bend=(random()-.5)*.011;
    const light=.83+.40*random(),rootColor=[.033,.017,.008],tipColor=[.13,.064,.023];
    // Two non-planar ribbons supply strand density at grazing angles;
    // alpha-cut irregular silhouettes eliminate the old solid tufts.
    for(let card=0;card<2;card++){
      const axis=across.clone().multiplyScalar(card?.63:1).addScaledVector(n,card?.78:.10).normalize();
      const base=locks.length/3,rows=9,col=3;
      for(let row=0;row<rows;row++){
        const t=row/(rows-1);
        const center=start.clone().addScaledVector(direction,length*t)
          .addScaledVector(n,-.001+rise*Math.sin(Math.PI*t*.88)+.002*t)
          .addScaledVector(across,bend*t*t);
        const taper=.25+.75*Math.sin(Math.PI*Math.pow(t,.75))+.16*t;
        const shade=.22+.78*t;
        for(let c=0;c<col;c++){
          const u=c/(col-1),offset=(u-.5)*2;
          const q=center.clone().addScaledVector(axis,offset*width*taper*(card?.66:1))
            .addScaledVector(n,.0015*(1-offset*offset)*Math.sin(Math.PI*t)).sub(head);
          locks.push(q.x,q.y,q.z);lockUV.push(u,t);
          for(let j=0;j<3;j++)lockColors.push((rootColor[j]+(tipColor[j]-rootColor[j])*shade)*light*(.82+.18*(1-Math.abs(offset))));
          if(row<rows-1&&c<col-1){const x=base+row*col+c;lockIndices.push(x,x+1,x+col,x+1,x+col+1,x+col);}
        }
      }
    }
    if(roots.length>=360)break;
  }
  const hairGeo=new THREE.BufferGeometry();
  hairGeo.setAttribute('position',new THREE.Float32BufferAttribute(locks,3));
  hairGeo.setAttribute('color',new THREE.Float32BufferAttribute(lockColors,3));
  hairGeo.setAttribute('uv',new THREE.Float32BufferAttribute(lockUV,2));
  hairGeo.setIndex(lockIndices);hairGeo.computeVertexNormals();
  const size=128,pixels=new Uint8Array(size*size*4);
  const strands=Array.from({length:27},(_,i)=>({x:(i+.5)/27,phase:random()*6.28,w:.006+random()*.009,end:.57+.43*random(),shade:.50+.5*random()}));
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size,t=(y+.5)/size;let alpha=0,lum=0;
    for(const h of strands){
      if(t>h.end)continue;
      const center=.5+(h.x-.5)*(1-.18*t)+.018*Math.sin(t*5+h.phase)*t;
      const dist=Math.abs(u-center),a=1-THREE.MathUtils.smoothstep(dist,h.w*.57,h.w+ .006);
      if(a>alpha){alpha=a;lum=h.shade;}
    }
    const k=(y*size+x)*4;
    pixels[k]=pixels[k+1]=pixels[k+2]=Math.round(255*(.57+.43*lum));
    pixels[k+3]=Math.round(255*alpha*Math.min(1,(1-t)*16));
  }
  const strandMap=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);
  strandMap.magFilter=THREE.LinearFilter;strandMap.minFilter=THREE.LinearMipmapLinearFilter;
  strandMap.generateMipmaps=true;strandMap.needsUpdate=true;
  const hair=new THREE.Mesh(hairGeo,new THREE.MeshStandardMaterial({map:strandMap,vertexColors:true,roughness:.44,metalness:0,alphaTest:.31,side:THREE.DoubleSide}));
  hair.name='Layered wet strand groom';hair.frustumCulled=false;rest.head.bone.add(hair);
  // Photographic CC0 hairstyle fitted to the exact morph, with
  // tangent-space normal texture. Never make a slow texture request a
  // prerequisite for riding: retain the procedural groom until ready.
  let hairDetail=null;
  if(data.groom){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(decode(data.groom.position,Float32Array),3));
    g.setAttribute('normal',new THREE.BufferAttribute(decode(data.groom.normal,Float32Array),3));
    g.setAttribute('uv',new THREE.BufferAttribute(decode(data.groom.uv,Float32Array),2));
    g.setIndex(new THREE.BufferAttribute(decode(data.groom.index,Uint16Array),1));
    const m=new THREE.MeshStandardMaterial({color:0xbaa88f,roughness:.47,metalness:0,alphaTest:.38,side:THREE.DoubleSide});
    hairDetail=new THREE.Mesh(g,m);hairDetail.visible=false;hairDetail.name='Fitted wet swept hair';hairDetail.frustumCulled=false;rest.head.bone.add(hairDetail);
    if(typeof document!=='undefined'){
      const loader=new THREE.TextureLoader();
      Promise.all([loader.loadAsync('textures/rider-hair.webp'),loader.loadAsync('textures/rider-hair-normal.webp')]).then(([albedo,normal])=>{
        albedo.encoding=THREE.sRGBEncoding;normal.encoding=THREE.LinearEncoding;
        albedo.anisotropy=4;normal.anisotropy=4;m.map=albedo;m.normalMap=normal;m.normalScale.set(.65,.65);m.needsUpdate=true;
        hairDetail.visible=true;hair.visible=false;
      }).catch(()=>{ /* licensed maps are nice-to-have, never blocking */ });
    }
  }
  const rigid=(name,p,q,scale=1)=>{const b=rest[name].bone;b.position.copy(p);b.quaternion.copy(q);b.scale.setScalar(scale);};
  const segment=(name,a,b)=>{const info=rest[name],delta=b.clone().sub(a),len=delta.length();
    const q=new THREE.Quaternion().setFromUnitVectors(info.dir.clone().normalize(),delta.clone().normalize());
    rigid(name,a,q,THREE.MathUtils.clamp(len/info.dir.length(),.72,1.32));
  };
  // A small continuous lumbar/ribcage bend sits on top of the global
  // torso lean. The pelvis stays on the deck; the neck and shoulder
  // sockets follow the lifted ribcage, so the hand IK stays attached.
  let spineLift=0;
  const spineWeight=name=>{
    const u=THREE.MathUtils.clamp((rest[name].head.z+.19)/.50,0,1);
    return u*u*(3-2*u);
  };
  const torsoMap=(name,torso)=>{
    const p=rest[name].head.clone(),w=spineWeight(name);
    p.y+=spineLift*w;p.z-=spineLift*.16*w;
    return p.add(new THREE.Vector3(0,0,.24)).applyMatrix4(torso.matrix);
  };
  function body(torso,load,compress,fore,lift=0){
    spineLift=lift;
    // Pelvis stays low on the deck; ribcage and clavicles articulate
    // progressively while the shoulders steer. Blend rotations along spine.
    const names=['pelvis','spine_01','spine_02','spine_03','clavicle_l','clavicle_r'];
    for(let i=0;i<names.length;i++){
      const n=names[i],k=Math.min(1,i/3),p=torsoMap(n,torso);
      p.x+=load*.035*(1-k);p.y-=compress*.035*(1-k);p.z-=fore*.28*(1-k);
      const q=new THREE.Quaternion().slerp(torso.quaternion,.30+.70*k);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-spineLift*1.35*spineWeight(n)));
      rigid(n,p,q);
    }
  }
  // Orient the anatomical palm, not merely the tiny wrist bone. Align
  // palm and knuckle axes to the board surface before curling fingers.
  // This avoids the previous sideways claw and twisted trailing wrist.
  function handPose(side,origin,direction,palmDown){
    const name='hand_'+side,w=rest[name],forward=rest['middle_01_'+side].head.clone().sub(w.head).normalize();
    const width=rest['index_01_'+side].head.clone().sub(rest['pinky_01_'+side].head).normalize();
    const restPalm=forward.clone().cross(width).normalize().multiplyScalar(side==='l'?1:-1);
    const aim=direction.clone().normalize();
    const q=new THREE.Quaternion().setFromUnitVectors(forward,aim);
    const normal=restPalm.applyQuaternion(q);
    normal.addScaledVector(aim,-normal.dot(aim)).normalize();
    const target=palmDown.clone().addScaledVector(aim,-palmDown.dot(aim)).normalize();
    if(target.lengthSq()>.01&&normal.lengthSq()>.01){
      const twist=Math.atan2(aim.dot(normal.clone().cross(target)),normal.dot(target));
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(aim,twist));
    }
    rigid(name,origin,q);
  }
  function fingers(side,curl){
    const wrist=rest['hand_'+side],scale=wrist.bone.scale.x;
    for(const digit of ['thumb','index','middle','ring','pinky']){
      let p=wrist.bone.position.clone(),a=wrist.head,q=wrist.bone.quaternion.clone();
      for(let j=1;j<=3;j++){
        const name=digit+'_0'+j+'_'+side,info=rest[name];if(!info)continue;
        const origin=info.head.clone().sub(a).multiplyScalar(scale).applyQuaternion(q).add(p);
        const dir=info.dir.clone().normalize().applyQuaternion(q);
        const axis=dir.clone().cross(new THREE.Vector3(0,-1,0)).normalize();
        if(axis.lengthSq()>.01){
          const angle=curl*(digit==='thumb'?.28:j===1?.45:.62);
          q.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,angle));
        }
        rigid(name,origin,q,scale);p=origin;a=info.head;
      }
    }
  }
  const vest=buildRashVest(mesh);
  return {mesh,hair,hairDetail,vest,rest,rigid,segment,torsoMap,body,handPose,fingers};
}
// Metric rig adapted from the original open-ocean character.
function buildSurfer(scene) {
  let headGrp, boardMesh, riderGrp;
  const sstep = (a, b, x) => {
    let t = Surf.clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  let toonGrad = null;
  function toonMat(color) {
    if (!toonGrad) {
      toonGrad = new THREE.DataTexture(
        new Uint8Array([90, 90, 90, 255, 168, 168, 168, 255, 220, 220, 220, 255, 255, 255, 255, 255]),
        4,
        1,
        THREE.RGBAFormat,
      );
      toonGrad.magFilter = toonGrad.minFilter = THREE.NearestFilter;
      toonGrad.needsUpdate = true;
    }
    return new THREE.MeshStandardMaterial({color, roughness: .83, metalness: 0});
  }
  function addOutlines(root) {
    // inverted-hull ink outline on every solid part
    const mat = new THREE.MeshBasicMaterial({ color: 0x121a26, side: THREE.BackSide });
    const list = [];
    root.traverse((o) => {
      if (o.isMesh && !o.userData.nool) list.push(o);
    });
    for (const m of list) {
      const o = new THREE.Mesh(m.geometry, mat);
      o.scale.setScalar(1.036);
      m.add(o);
    }
  }
  function buildRiderMesh() {
    riderGrp = new THREE.Group();
    riderGrp.rotation.order = 'YXZ';
    const skin = toonMat(0xc88967);
    const suit = toonMat(0x23313b); // charcoal neoprene
    const suit2 = toonMat(0x24333e); // ink boardshorts
    const dark = riderSurface(toonMat(0x15171b),'rubber');
    const white = toonMat(0xf2efe4);
    const hair = toonMat(0x4a3320);
    const deck = riderSurface(toonMat(0xe8b82e),'deck'); // sunflower deck
    const railc = riderSurface(toonMat(0xd83b27),'rail'); // dark rails
    const slick = riderSurface(toonMat(0xd94a0b),'slick'); // orange PE slick: visible at the apex of an invert
    const fin = riderSurface(toonMat(0x277273),'fin'); // muted ocean-teal rubber blade

    // ---------- the board: bodyboard plan-form — wide rounded nose, rail taper, swallow tail ----------
    const mkBoardShape = () => {
      const s = new THREE.Shape();
      // Broad, nearly square nose, rounded corners, parallel upper rails,
      // tapered lower rails and shallow continuous crescent (not a swallow fin).
      s.moveTo(-.175,.97);
      s.quadraticCurveTo(0,1.005,.175,.97);
      s.bezierCurveTo(.315,.96,.345,.84,.355,.68);
      s.bezierCurveTo(.376,.45,.365,.20,.349,-.10);
      s.bezierCurveTo(.335,-.38,.310,-.73,.285,-.935);
      s.quadraticCurveTo(.272,-.99,.228,-.989);
      s.quadraticCurveTo(0,-.775,-.228,-.989);
      s.quadraticCurveTo(-.272,-.99,-.285,-.935);
      s.bezierCurveTo(-.310,-.73,-.335,-.38,-.349,-.10);
      s.bezierCurveTo(-.365,.20,-.376,.45,-.355,.68);
      s.bezierCurveTo(-.345,.84,-.315,.96,-.175,.97);
      return s;
    };
    const mkBoard = (th, bv, sc) => {
      const geo = new THREE.ExtrudeGeometry(mkBoardShape(), {
        depth: th,
        bevelEnabled: true,
        bevelThickness: bv,
        bevelSize: bv * sc,
        bevelSegments: 3,
        steps: 1,
        curveSegments: 14,
      });
      geo.rotateX(Math.PI / 2); // shape plane → horizontal, thickness up
      geo.scale(sc, 1, sc);
      const pa = geo.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        // nose + tail rocker (tips UP)
        const z = pa.getZ(i);
        pa.setY(i, pa.getY(i) + (0.035 * sstep(0.5, 1.0, z) + 0.011 * sstep(0.48, 0.98, -z)));
      }
      geo.computeVertexNormals();
      return geo;
    };
    boardMesh = new THREE.Mesh(mkBoard(0.042, 0.015, 1), [deck, railc]);
    boardMesh.position.y = 0.02;
    boardMesh.userData.nool = true;
    const boardSlick = new THREE.Mesh(mkBoard(0.01, 0.007, 0.968), [slick, slick]);
    // The bottom cap of the deck reaches -.037 including its bevel.
    // Place the PE slick below it instead of hiding the orange underside
    // within the foam core when the board turns upside down.
    boardSlick.position.y = -0.036;
    boardSlick.userData.nool = true;
    const noseBump = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), white);
    noseBump.scale.set(1.9, 0.32, 1.7);
    noseBump.position.set(0, 0.068, 0.6);
    noseBump.userData.nool = true;
    const logo = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 14), railc);
    logo.position.set(0, 0.052, -0.05);
    logo.userData.nool = true;
    const boardLine = new THREE.Mesh(
      mkBoard(0.004, 0.002, 1.03),
      new THREE.MeshBasicMaterial({ color: 0x121a26 }),
    );
    boardLine.position.y = -0.004;
    boardLine.userData.nool = true; // ink under the rails: silhouette from above
    const boardGrp = new THREE.Group();
    boardGrp.add(boardLine, boardMesh, boardSlick);
    boardGrp.scale.set(.76, .80, .53); // compact ~1.06 m by .58 m bodyboard
    boardGrp.position.z = .14;
    riderGrp.userData.board=boardGrp;
    riderGrp.add(boardGrp);

    // Anatomical lofts: connected elliptical cross-sections for each muscle group.
    // Geometry is authored in metres; the board and body have independent profiles.
    const teal = toonMat(0x08aaaa),
      seam = toonMat(0x52616b),
      hairMat = toonMat(0x30261f);
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    function loft(rings, mat, parent = riderGrp, panel = false) {
      if(panel){
        const source=rings;
        rings=[];
        for(let j=0;j<source.length-1;j++){
          const p0=source[Math.max(0,j-1)],p1=source[j],p2=source[j+1],p3=source[Math.min(source.length-1,j+2)];
          for(let i=0;i<4;i++){
            const t=i/4;
            rings.push(p1.map((v,k)=>k===0?v+(p2[k]-v)*t:
              .5*((2*v)+(-p0[k]+p2[k])*t+(2*p0[k]-5*v+4*p2[k]-p3[k])*t*t+(-p0[k]+3*v-3*p2[k]+p3[k])*t*t*t)));
          }
        }
        rings.push(source[source.length-1]);
      }
      const points = [],
        inds = [],
        colors = [],
        seg = panel ? 36 : 24;
      for (let j = 0; j < rings.length; j++) {
        const [z, y, rx, ry] = rings[j];
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * Math.PI * 2,
            xx = Math.cos(a),
            yy = Math.sin(a);
          points.push(xx * rx, y + yy * ry, z);
          if (panel) {
            const stripe = Math.abs(xx) > 0.78 && yy > -0.24;
            const c = new THREE.Color(stripe ? 0x08aaaa : 0x282732);
            colors.push(c.r, c.g, c.b);
          }
        }
      }
      for (let j = 0; j < rings.length - 1; j++)
        for (let i = 0; i < seg; i++) {
          const a = j * seg + i,
            b = j * seg + ((i + 1) % seg),
            c = a + seg,
            d = b + seg;
          inds.push(a, b, c, b, d, c);
        }
      for (let i = 1; i < seg - 1; i++) {
        inds.push(0, i + 1, i);
        const o = (rings.length - 1) * seg;
        inds.push(o, o + i, o + i + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      g.setIndex(inds);
      g.computeVertexNormals();
      if (panel) {
        g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        mat = new THREE.MeshStandardMaterial({color: 0xffffff, vertexColors: true, roughness: 0.88});
      }
      const m = new THREE.Mesh(g, mat);
      parent.add(m);
      return m;
    }
    function ball(mat, scale, pos, parent = riderGrp) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), mat);
      m.scale.set(...scale);
      m.position.set(...pos);
      parent.add(m);
      return m;
    }
    function tubeLine(points, radius, mat, parent = riderGrp) {
      const curve = new THREE.CatmullRomCurve3(points.map((a) => v(...a)));
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 6, false), mat);
      m.userData.nool = true;
      parent.add(m);
      return m;
    }
    const torso = new THREE.Group();
    torso.position.set(0,0,-.24);
    const torsoStart = riderGrp.children.length;
    // Smooth, tapered waist and broad upper back with contrast wetsuit panels.
    loft(
      [
        [-0.34, 0.115, 0.02, 0.025],
        [-0.29, 0.13, 0.122, 0.074],
        [-0.19, 0.145, 0.145, 0.083],
        [-0.07, 0.155, 0.128, 0.087],
        [0.07, 0.174, 0.135, 0.096],
        [0.22, 0.194, 0.178, 0.105],
        [0.34, 0.203, 0.196, 0.101],
        [0.43, 0.205, 0.13, 0.082],
        [0.48, 0.218, 0.043, 0.041],
      ],
      suit,
      riderGrp,
      true,
    );
    tubeLine(
      [
        [0, 0.21, -0.29],
        [0, 0.235, -0.06],
        [0, 0.27, 0.12],
        [0, 0.302, 0.34],
        [0, 0.275, 0.43],
      ],
      0.004,
      seam,
    );
    for (const side of [-1, 1]) {
      tubeLine(
        [
          [side * 0.09, 0.207, -0.24],
          [side * 0.1, 0.232, -0.04],
          [side * 0.115, 0.263, 0.15],
          [side * 0.145, 0.274, 0.34],
        ],
        0.0035,
        dark,
      );
    }
    ball(skin, [0.054, 0.065, 0.082], [0, 0.252, 0.465]);
    headGrp = new THREE.Group();
    headGrp.position.set(0, 0.285, 0.51);
    riderGrp.add(headGrp);
    ball(skin, [0.073, 0.086, 0.083], [0, 0.033, 0.035], headGrp);
    ball(skin, [0.054, 0.046, 0.066], [0, 0.003, 0.052], headGrp);
    // Overlapping swept locks rather than a smooth helmet.
    ball(hairMat, [0.076, 0.068, 0.077], [0, 0.063, 0.018], headGrp);
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.014;
      const g = ball(hairMat, [0.017, 0.027, 0.058], [x, 0.078 - Math.abs(x) * 0.2, 0.019], headGrp);
      g.rotation.y = -0.34 + i * 0.035;
      g.rotation.x = -0.24;
    }
    for (let side of [-1, 1]) ball(skin, [0.014, 0.025, 0.015], [side * 0.071, 0.022, 0.031], headGrp);
    ball(skin, [0.014, 0.018, 0.019], [0, 0.02, 0.118], headGrp);
    // Face details stay subtle in a rear-facing chase view.
    const brow=toonMat(0x493629), lipMat=toonMat(0xa75f50);
    for(const side of [-1,1]){
      ball(skin,[.016,.024,.017],[side*.072,.02,.034],headGrp);
      ball(brow,[.018,.004,.008],[side*.026,.043,.105],headGrp);
      ball(white,[.012,.007,.004],[side*.026,.034,.108],headGrp);
      ball(dark,[.005,.005,.003],[side*.026,.034,.112],headGrp);
    }
    ball(lipMat,[.024,.004,.008],[0,-.008,.105],headGrp);
    const bodyParts=riderGrp.children.slice(torsoStart);
    riderGrp.add(torso);
    torso.updateMatrixWorld(true);
    for(const part of bodyParts)torso.attach(part);
    riderGrp.userData.torso=torso;
    // Each limb is a joined pair of organic tapered segments. Local +Z points to its end.
    function segment(parent, mat, profile) {
      return loft(
        profile.map(([z, rx, ry]) => [z, 0, rx, ry]),
        mat,
        parent,
      );
    }
    // A deforming tube with a smooth elbow/knee instead of two separate blocks.
    // The attachment groups remain for the articulated hands and fins.
    function limb(matA, matB, profA, profB) {
      const group=new THREE.Group(), lower=new THREE.Group();
      group.add(lower); riderGrp.add(group);
      const rows=25, cols=18, positions=new Float32Array(rows*cols*3), colors=new Float32Array(rows*cols*3), indices=[];
      const a=matA.color, b=matB.color;
      for(let j=0;j<rows;j++){
        const u=j/(rows-1), c=a.clone().lerp(b,sstep(.43,.51,u));
        for(let k=0;k<cols;k++){
          const i=j*cols+k;colors.set([c.r,c.g,c.b],i*3);
          if(j<rows-1){const next=j*cols+(k+1)%cols; indices.push(i,next,i+cols,next,next+cols,i+cols);}
        }
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
      geo.setIndex(indices);
      const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84,side:THREE.DoubleSide}));
      mesh.frustumCulled=false; riderGrp.add(mesh);
      return {group,lower,mesh,profA,profB,rows,cols};
    }
    const sampleProfile=(p,u)=>{
      let i=0;while(i<p.length-2&&p[i+1][0]<u)i++;
      const f=Surf.clamp((u-p[i][0])/(p[i+1][0]-p[i][0]));
      return [p[i][1]*(1-f)+p[i+1][1]*f,p[i][2]*(1-f)+p[i+1][2]*f];
    };
    function pose(pair,origin,joint,end){
      const d=joint.clone().sub(origin), e=end.clone().sub(joint);
      pair.group.position.copy(origin);
      pair.group.quaternion.setFromUnitVectors(v(0,0,1),d.clone().normalize());
      pair.lower.position.copy(d.clone().applyQuaternion(pair.group.quaternion.clone().invert()));
      pair.lower.quaternion.setFromUnitVectors(v(0,0,1),e.clone().normalize().applyQuaternion(pair.group.quaternion.clone().invert()));
      if(!pair.mesh.visible)return;
      const a=pair.mesh.geometry.attributes.position;
      const center=u=>{
        if(u<.40)return origin.clone().lerp(joint,u*2);
        if(u>.60)return joint.clone().lerp(end,(u-.5)*2);
        // Rounded elbow: a quadratic blend between the two straight sections.
        const f=(u-.40)/.20, p=origin.clone().lerp(joint,.8), q=joint.clone().lerp(end,.2);
        return p.multiplyScalar((1-f)**2).addScaledVector(joint,2*f*(1-f)).addScaledVector(q,f*f);
      };
      for(let j=0;j<pair.rows;j++){
        const u=j/(pair.rows-1), c=center(u), tangent=center(Math.min(1,u+.015)).sub(center(Math.max(0,u-.015))).normalize();
        let radial=v(0,1,0).cross(tangent).normalize();
        if(radial.lengthSq()<.01)radial=v(1,0,0);
        const vertical=tangent.clone().cross(radial).normalize();
        const p=u<.5?sampleProfile(pair.profA,u*2):sampleProfile(pair.profB,(u-.5)*2);
        for(let k=0;k<pair.cols;k++){
          const angle=k/pair.cols*Math.PI*2, pt=c.clone().addScaledVector(radial,p[0]*Math.cos(angle)).addScaledVector(vertical,p[1]*Math.sin(angle));
          a.setXYZ(j*pair.cols+k,pt.x,pt.y,pt.z);
        }
      }
      a.needsUpdate=true;pair.mesh.geometry.computeVertexNormals();
    }
    // Two-bone inverse kinematics holds actual anatomical lengths as hands
    // slide, release, re-grip and reach; shoulders and elbows no longer stretch.
    function ik(origin,target,elbowHint,l1,l2){
      const dir=target.clone().sub(origin), distance=Surf.clamp(dir.length(),Math.abs(l1-l2)+.01,l1+l2-.005);
      dir.normalize();const end=origin.clone().addScaledVector(dir,distance);
      const pole=elbowHint.clone().sub(origin);pole.addScaledVector(dir,-pole.dot(dir)).normalize();
      if(pole.lengthSq()<.01)pole.set(1,0,0);
      const along=(l1*l1-l2*l2+distance*distance)/(2*distance), bend=Math.sqrt(Math.max(0,l1*l1-along*along));
      return [origin.clone().addScaledVector(dir,along).addScaledVector(pole,bend),end];
    }
    riderGrp.userData.ik=ik;
    const pairs = [];
    const armProfile = [
      [0, 0.043, 0.043],
      [0.15, 0.054, 0.052],
      [0.53, 0.049, 0.044],
      [0.85, 0.036, 0.037],
      [1, 0.037, 0.034],
    ];
    const foreProfile = [
      [0, 0.035, 0.035],
      [0.25, 0.041, 0.036],
      [0.62, 0.028, 0.027],
      [1, 0.022, 0.02],
    ];
    const thighProfile = [
      [0, 0.071, 0.065],
      [0.25, 0.077, 0.065],
      [0.55, 0.066, 0.052],
      [0.82, 0.047, 0.047],
      [1, 0.043, 0.042],
    ];
    const calfProfile = [
      [0, 0.043, 0.04],
      [0.27, 0.051, 0.042],
      [0.59, 0.035, 0.031],
      [1, 0.025, 0.025],
    ];
    for (let side of [-1, 1]) {
      const arm = limb(suit,skin,armProfile,foreProfile);
      const hand = new THREE.Group();
      arm.lower.add(hand);
      ball(skin,[.027,.013,.038],[0,0,.027],hand);
      const fingers=[];
      for(let i=0;i<4;i++){
        const finger=new THREE.Group(), length=[.040,.047,.044,.034][i];
        finger.position.set((i-1.5)*.014,0,.055);
        ball(skin,[.007,.007,length*.32],[0,0,length*.25],finger);
        const tip=new THREE.Group();tip.position.z=length*.51;
        ball(skin,[.0065,.0065,length*.27],[0,0,length*.24],tip);
        finger.add(tip);hand.add(finger);fingers.push({finger,tip});
      }
      const thumb=new THREE.Group();thumb.position.set(-side*.025,-.003,.016);
      thumb.rotation.y=-side*.72;
      ball(skin,[.009,.008,.022],[0,0,.018],thumb);hand.add(thumb);
      const leg = limb(suit2, skin, thighProfile, calfProfile);
      // Short bodyboarding fin, not a dive fin: asymmetrical rounded trapezoid, rubber ribs.
      const finGroup = new THREE.Group();
      leg.lower.add(finGroup);
      // A single contoured moulded pocket encloses the real foot, with
      // a heel strap and a taper into the blade rather than stacked ovals.
      const pocket=loft([
        [-.052,.008,.027,.015],[-.027,.013,.041,.025],[.020,.012,.052,.033],
        [.070,.009,.055,.030],[.123,.005,.056,.023],
        [.170,.000,.050,.012],[.187,-.002,.040,.006]
      ],dark,finGroup);
      pocket.position.x=-side*.039;
      tubeLine([[-side*.039-.040,.031,-.019],[-side*.039-.024,.055,-.034],
        [-side*.039,.066,-.038],[-side*.039+.024,.055,-.034],[-side*.039+.040,.031,-.019]],.006,dark,finGroup);
      // Single curved, asymmetrical rubber blade, tapered thickness and
      // rounded trailing edge; thumb-like outside tip and short inside
      // edge are shaped for fast prone bodyboard kicks, not diving fins.
      const bladePos=[],bladeIdx=[],finRows=19,finCols=17;
      for(let j=0;j<finRows;j++){
        const t=j/(finRows-1);
        const w=.036+.047*Math.sin(t*Math.PI*.67);
        for(let i=0;i<finCols;i++){
          const u=i/(finCols-1)*2-1;
          const x=-side*.039+side*(w*u+.012*t*t);
          const z=.120+t*(.205+.033*u)-.027*t*t*Math.pow(Math.abs(u),5);
          const camber=.005+.017*t*t+.007*(1-u*u)*Math.sin(t*Math.PI);
          bladePos.push(x,camber,z);
          if(j<finRows-1&&i<finCols-1){
            const a=j*finCols+i,b=a+finCols;
            if(side>0)bladeIdx.push(a,b,a+1,a+1,b,b+1);else bladeIdx.push(a,a+1,b,a+1,b+1,b);
          }
        }
      }
      const count=bladePos.length/3;
      for(let i=0;i<count;i++)bladePos.push(bladePos[i*3],bladePos[i*3+1]-(.004+.004*(1-Math.floor(i/finCols)/(finRows-1))),bladePos[i*3+2]);
      const topIdx=bladeIdx.slice();for(let i=0;i<topIdx.length;i+=3)bladeIdx.push(topIdx[i]+count,topIdx[i+2]+count,topIdx[i+1]+count);
      const rim=[];
      for(let i=0;i<finCols;i++)rim.push(i);
      for(let j=1;j<finRows;j++)rim.push(j*finCols+finCols-1);
      for(let i=finCols-2;i>=0;i--)rim.push((finRows-1)*finCols+i);
      for(let j=finRows-2;j>0;j--)rim.push(j*finCols);
      for(let i=0;i<rim.length;i++){const a=rim[i],b=rim[(i+1)%rim.length];bladeIdx.push(a,b,b+count,a,b+count,a+count);}
      const fg=new THREE.BufferGeometry();
      fg.setAttribute('position',new THREE.Float32BufferAttribute(bladePos,3));fg.setIndex(bladeIdx);fg.computeVertexNormals();
      const flipper=new THREE.Mesh(fg,fin);finGroup.add(flipper);
      for (let i of [-1, 1]) tubeLine([
        [-side*.039+i*.027,.010,.15],
        [-side*.039+i*.049,.014,.213],
        [-side*.039+i*.064,.024,.29]
      ],.0028,dark,finGroup);

      pairs.push({ side, arm, hand, fingers, thumb, leg, finGroup, grip:null });
    }
    riderGrp.userData.pairs = pairs;
    riderGrp.userData.pose = pose;
    for (let i = 0; i < 12; i++) {
      const a = i * 2.399,
        u = Math.sin(a),
        w = Math.cos(a);
      const lock = ball(
        hairMat,
        [0.014, 0.010, 0.035],
        [u * 0.056, 0.061 + 0.018 * Math.cos(i * 6.7), 0.02 + w * 0.050],
        headGrp,
      );
      lock.rotation.set(0.4 * Math.sin(i), a, 0.4 * w);
      tubeLine(
        [
          [u * 0.05, 0.098, 0.02 + w * 0.034],
          [u * 0.082, 0.077, 0.02 + w * 0.065],
          [u * 0.073, 0.046, w * 0.081],
        ],
        0.0032,
        i % 3 ? hairMat : hair,
        headGrp,
      );
    }
    headGrp.scale.setScalar(1.06);
    for (const pair of pairs) {
      pair.finGroup.scale.set(.98,1.05,1.10);
      pair.hipMesh=ball(suit2,[.087,.073,.113],[pair.side*.068,.14,-.25]);
    }
    // Natural continuous materials rather than separate ink outlines around
    // every joint (which made the human look like an action figure).
    scene.add(riderGrp);
  }
  buildRiderMesh();
  const human=buildHumanSkin(riderGrp);
  if(human){
    const keep=new Set();
    riderGrp.userData.board.traverse(o=>keep.add(o));
    for(const pair of riderGrp.userData.pairs)pair.finGroup.traverse(o=>keep.add(o));
    keep.add(human.mesh);keep.add(human.vest);keep.add(human.hair);if(human.hairDetail)keep.add(human.hairDetail);
    riderGrp.traverse(o=>{if(o.isMesh&&!keep.has(o))o.visible=false;});
    riderGrp.userData.human=human;
  }
  const shaded=new Set();riderGrp.traverse(o=>{if(o.material?.userData?.seaShade)shaded.add(o.material.userData.seaShade);});
  const v = (...a) => new THREE.Vector3(...a);
  let previous, poseState={load:0,reach:0,arch:0,twist:0,legs:0,sway:0,compression:0,fore:0,fin:0,look:0,heave:0,boardClearance:0,stroke:0,spine:0,trimLegs:0,seaShade:0}, lastT=0;
  const smooth=(a,b,x)=>{const u=Surf.clamp((x-a)/(b-a));return u*u*(3-2*u);};
  const mix=(a,b,t)=>a+(b-a)*t;
  const draw=(r,pitch,bank,yaw) => {
    const air=r.air>0,wiped=!!r.crash&&!!r.wipeBoard,paddling=r.phase==='paddle',t=r.t, snap=previous!==r;previous=r;
    const dt=snap?1:Math.max(0,Math.min(.1,t-lastT));lastT=t;
    const f=snap?1:1-Math.exp(-dt*8.5);
    const load=r.railLoad??r.lean??0;
    const recover=air?Surf.clamp(-r.vy/7):0;
    const invert=air&&r.airTrick==='invert'?(r.airStyle||0):0;
    // The board leads the move; the body unfolds beneath it and the fins
    // fan out later. Smooth the two articulations independently of roll.
    const invertPose=air&&r.airTrick==='invert'?authoredInvert(r.trickProgress||0):{extension:0,scissor:0,tuck:0};
    const extension=invertPose.extension,scissor=invertPose.scissor,preTuck=invertPose.tuck;
    const aerialTuck=air&&(r.airTrick==='roll'||r.airTrick==='forward'||r.airTrick==='reverse')?(r.airStyle||0):0;
    const spinPhase=r.airTrick==='ars'?(r.arsSpinPhase||0):r.trickProgress||0;
    const spinTuck=air&&['forward','reverse','backflip','ars'].includes(r.airTrick)?Math.pow(Math.sin(Math.PI*Surf.clamp(spinPhase)),.78):0;
    const release=wiped?1:r.surfaceSpinning?0:air? (r.airTrick==='invert'?0:r.airTrick?.08:(1-recover)*.28) : smooth(.22,.84,Math.abs(load))*.61*(1-.86*(r.cutback||0));
    poseState.legs=mix(poseState.legs,r.legs||0,f);
    poseState.load=mix(poseState.load,load,f);
    poseState.reach=mix(poseState.reach,release,f);
    // Independent upper-body mass shifts: compress into a loaded rail,
    // extend from the bottom turn, and absorb the moving water beneath.
    const drive=air?0:(r.bottomDrive||0),cut=air?0:(r.cutback||0),wash=air?0:(r.washDrive||0);
    // The same real pump stroke that drives the board also compresses
    // the rider's elbows/chest on descent, then extends and loads the
    // inside rail during the climb. This is visual only.
    const planing=!air&&!wiped&&r.phase==='ride'&&!r.surfaceSpinning&&(r.duck||0)<.12;
    const stroke=planing?Surf.clamp(r.pumpStroke||0,-1,1):0;
    poseState.stroke=mix(poseState.stroke,stroke,f);
    const sink=Math.max(0,poseState.stroke),rise=Math.max(0,-poseState.stroke);
    const chamber=r.inTube&&r.sea.aperture?smooth(1.30,2.50,r.sea.aperture(r.x,r.z)):1;
    poseState.seaShade=mix(poseState.seaShade,!air&&r.inTube?.83:0,f);
    for(const u of shaded)u.value=poseState.seaShade;
    const profile=planing?(.054+.028*rise-.030*sink+.009*(r.inTube?1:0))*chamber:0;
    poseState.spine=mix(poseState.spine,profile,f);
    poseState.trimLegs=mix(poseState.trimLegs,planing?chamber*(r.inTube?1:.35+.22*rise)*(1-Surf.clamp((r.legs||0)*2)):0,snap?1:1-Math.exp(-dt*4.5));
    const flow=r.sea.sample(r.x,r.z);
    const pulse=air?0:Surf.clamp(Math.abs(flow.st)*.11+Math.abs(flow.rebound)*.10,0,.32);
    poseState.heave=mix(poseState.heave,pulse,f);
    const compress=(r.inTube?.26:0)+Math.abs(load)*.38+(r.land||0)*.65+cut*.25+poseState.heave;
    const nextLip=r.sea.lip(r.z+4.3);
    poseState.look=mix(poseState.look,air?0:Surf.clamp((r.x-nextLip.x-3.5)*.055,-.21,.25),f);
    poseState.compression=mix(poseState.compression,Surf.clamp(compress),f);
    poseState.sway=mix(poseState.sway,air?0:-load*.108, f);
    poseState.fore=mix(poseState.fore,air?-.018:.083*drive+.038*wash-.055*cut+(planing?.020*sink-.016*rise:0),f);
    const supportedArch=(r.inTube?.36+.108*chamber+.06*drive-.10*poseState.compression:.50+.12*drive-.16*poseState.compression)+(planing?(.035*rise-.024*sink)*chamber:0);
    const desiredArch=wiped?-.36:air?.26+.19*invert-.12*aerialTuck+.40*spinTuck:Math.max(.10,supportedArch-.48*(r.duck||0)-(paddling?.17:0));
    poseState.arch=mix(poseState.arch,desiredArch,f);
    poseState.twist=mix(poseState.twist,-load*.52-.35*cut+.18*invert,f);
    poseState.fin=mix(poseState.fin,air?0:Math.abs(load)*.75+drive*.4,f);
    const L=poseState.load, reach=poseState.reach, lift=poseState.legs, shift=poseState.sway, crouch=poseState.compression, fore=poseState.fore;
    riderGrp.position.set(r.x,r.y+(paddling?.048:.105)-.68*r.duck,-r.z);
    // Match the actual planing surface over the board footprint. The
    // broader, eased camera pose can lag the steep lip; measuring a
    // fore/aft contact chord keeps the nose and tail aligned to water.
    let boardPitch=pitch,boardBank=bank;
    if(!air&&!r.crash&&r.duck<.12){
      const face=yaw+(r.surfaceAngle||0),sin=Math.sin(face),cos=Math.cos(face);
      const h=(u,v)=>r.sea.height(r.x+u*sin+v*cos,r.z+u*cos-v*sin);
      const chordPitch=Math.atan2(h(.49,0)-h(-.39,0),.88);
      const chordBank=-Math.atan2(h(0,.24)-h(0,-.24),.48);
      boardPitch=mix(pitch,chordPitch,.72);
      // Retain the rider's commanded rail pressure rather than snapping
      // the board completely flat across the curved water.
      boardBank=mix(bank,chordBank,.46)+.12*L;
    }
    riderGrp.rotation.set(-boardPitch-(r.airPitch||0),Math.PI-yaw-(r.surfaceAngle||0)-(r.airYaw||0),boardBank+r.angle,'YXZ');
    if(wiped){
      riderGrp.rotation.set(r.wipeRot.x,r.wipeRot.y,r.wipeRot.z,'YXZ');
      // Board is an independent ballistic body, transformed into the
      // tumbling rider's local coordinates only for rendering.
      const b=r.wipeBoard,inv=riderGrp.quaternion.clone().invert(),board=riderGrp.userData.board;
      board.position.copy(v(b.x,b.y,-b.z).sub(riderGrp.position).applyQuaternion(inv));
      board.quaternion.copy(inv.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(b.rx,b.ry,b.rz,'YXZ'))));
    }else{
      const board=riderGrp.userData.board;board.position.set(0,0,.14);board.quaternion.identity();
    }
    // The planing board sits on a local curved surface, not merely the
    // height sampled at its centre. Prevent the deck from visibly
    // sinking through the face when rail/pitch lag on a steep transition.
    // A loaded rail can still be submerged slightly; air/duck physics
    // retain their exact original root.
    let clearance=0;
    if(!air&&!r.crash&&r.duck<.12){
      for(const [x,z] of [[-.23,.41],[.23,.41],[-.21,-.29],[.21,-.29],[0,.49],[0,-.32]]){
        const q=v(x,.032,z).applyQuaternion(riderGrp.quaternion).add(riderGrp.position);
        const penetration=r.sea.height(q.x,-q.z)-q.y;
        clearance=Math.max(clearance,penetration-.025);
      }
      clearance=Surf.clamp(clearance,0,.22);
    }
    poseState.boardClearance=mix(poseState.boardClearance,clearance,clearance>poseState.boardClearance?Math.min(1,dt*24):f);
    if(!air&&!r.crash&&r.duck<.12)riderGrp.position.y+=poseState.boardClearance;
    const torso=riderGrp.userData.torso;
    // Reference invert: hips separate from the deck; chest reaches back
    // toward the held nose. The arm IK maintains fixed bone lengths.
    torso.position.set(shift+.065*extension,-.027*crouch+.018*drive+.245*extension-.035*spinTuck-.038*preTuck,-.24+fore-.085*extension+.038*spinTuck+.028*preTuck);
    torso.rotation.set(mix(-poseState.arch,.14,extension),mix(poseState.twist,.30,extension),mix(-L*.39,.18,extension),'YXZ');
    torso.updateMatrix();
    if(human)human.body(torso,L,crouch,fore,poseState.spine);
    for(const p of riderGrp.userData.pairs){
      const s=p.side, leading=s===1,side=s===1?'l':'r';
      const shoulder=human?human.torsoMap('upperarm_'+side,torso):v(s*.174,.21,.35+.24).applyMatrix4(torso.matrix);
      if(!air&&!wiped){
        // Small shoulder blade protraction follows the hand loading the rail.
        shoulder.z+=(leading?.012:-.014)*Math.abs(L)+.017*drive;
        shoulder.y-=Math.max(0,s*L)*.016;
      }
      const pressure=Surf.clamp(-L);
      // Lead hand rides the rounded nose and slides inboard/outboard as
      // elbow and shoulder load the rail. Trailing hand slides along its
      // rail, then reaches free to counterbalance a carve or an invert.
      const noseGrip=v(s*(.171+.034*pressure-.025*L+(planing?.010*rise:0)),.066+.026*pressure+.045*cut,.52-.067*pressure+.04*invert+(planing?.020*sink-.025*rise:0));
      const railGrip=v(s*(.248-.016*Math.abs(L)),.056-.012*cut,.17-.18*L-.045*pressure+.09*cut+(planing?-.048*sink+.052*rise:0));
      const free=v(s*(.38+.19*reach),.12+.18*invert+.12*Math.max(0,-L),-.07+.29*invert+.10*cut);
      let target=leading?noseGrip:railGrip.lerp(free,reach);
      if(r.airTrick==='invert'){
        // Both hands stay on the board as the rider extends away. Move
        // the trailing grip up the rail before the full layback.
        target.lerp(leading?v(.17,.065,.54):v(-.245,.061,.35),extension);
      }
      if(paddling){
        // Alternate the free arm's stroke while the other grips the nose;
        // continuous sinoidal phase makes the stroke lead the recovering fin.
        const phase=t*5.0+(s>0?0:Math.PI),stroke=Math.max(0,Math.sin(phase));
        const sweep=v(s*(.29+.14*stroke),.07+.045*Math.cos(phase),.20+.32*Math.cos(phase));
        target.lerp(sweep,stroke*.82);
      }
      if(wiped)target=shoulder.clone().add(v(s*(.26+.08*Math.sin(t*7+s)),.14+.07*Math.cos(t*5+s),-.16+.18*Math.sin(t*4+s)));
      if(r.duck)target.y+=.015*r.duck;
      if(!p.grip||snap)p.grip=target.clone();else p.grip.lerp(target,1-Math.exp(-dt*(leading?15:10)));
      const hint=leading?v(s*(.19+.065*crouch+(planing?.015*sink:0)),.065+.04*drive+(planing?.018*rise:0),.13-.045*L):
        v(s*(.25+.045*crouch+(planing?.022*sink:0)),.055+.07*L+(planing?.022*rise:0),-.055-.08*cut);
      hint.lerp(v(s*.36,.18,.36),extension);
      const [elbow,handEnd]=riderGrp.userData.ik(shoulder,p.grip,hint,human?human.rest['upperarm_'+side].dir.length():.285,human?human.rest['lowerarm_'+side].dir.length():.268);
      riderGrp.userData.pose(p.arm,shoulder,elbow,handEnd);
      p.hand.position.z=handEnd.distanceTo(elbow);
      // Wrists orient fingers towards the rail while fingers curl around it,
      // then open and fan out during a release. Palm is no longer a fist.
      const wanted=leading? v(s*.34,-.21,.92):v(s*.88,-.21,.38);
      wanted.lerp(v(s*.6,-.05,.8),leading?0:reach).normalize();
      if(human){
        human.segment('upperarm_'+side,shoulder,elbow);
        human.segment('lowerarm_'+side,elbow,handEnd);
        human.handPose(side,handEnd,wanted,v(-s*.12,-1,.03).lerp(v(-s*.45,-.3,.65),leading?0:reach));
      }
      const armQ=p.arm.group.quaternion.clone().multiply(p.arm.lower.quaternion).invert();
      p.hand.quaternion.setFromUnitVectors(v(0,0,1),wanted.applyQuaternion(armQ));
      const curl=leading?.92:mix(.96,.09,reach*(1-extension));
      if(human)human.fingers(side,curl);
      for(let i=0;i<p.fingers.length;i++){
        const {finger,tip}=p.fingers[i];
        finger.rotation.x=curl*.69;finger.rotation.y=(i-1.5)*.13*(leading?.22:reach);
        tip.rotation.x=curl*.9;
      }
      const kick=!air&&!r.inTube&&lift<.1?Math.sin(t*(paddling?9.5:r.speed<5.7?9:5.6)+s*1.57)*(paddling?.17:r.speed<5.7?.08:.028+.044*poseState.fin):0;
      const hip=human?human.torsoMap('thigh_'+side,torso):v(s*.077+shift*.72,.123-.021*crouch,-.255+fore*.65);
      if(p.hipMesh)p.hipMesh.position.set(s*.068+shift*.72,.14-.021*crouch,-.25+fore*.65);
      // Photo-reference invert: a pronounced asymmetric scissor of the fins;
      // yaw spins and barrel rolls tuck both knees instead.
      const foot=v(s*(.123+invert*(s>0?.30:.22)+.03*lift-.035*aerialTuck)+shift*.33+s*.035*poseState.fin+s*.040*poseState.trimLegs,
        .095+kick+.46*lift+(!air?poseState.trimLegs*(s>0?.15:.24):0)+(!air?.11*poseState.fin*(s*L>0?.10:1)+.10*drive*(s===1?1:0)+.075*cut*(s===-1?1:0):0)+(.19*(1-recover)+invert*(s>0?.34:-.15)+.25*aerialTuck)*(air?1:0),
        (human?-1.08:-.951)+.29*lift+(!air?poseState.trimLegs*(s>0?.10:.15):0)+.035*poseState.fin+.17*invert*(s>0?1:-.45)+.20*aerialTuck);
      // At the peak of the invert use hip-relative leg extension. One
      // leg reaches up/out, the other down/out, as in a real scissor;
      // do not simply rotate an otherwise rigid prone body with the board.
      const extended=hip.clone().add(s>0?v(.32,.66,-.42):v(-.38,-.60,-.44));
      foot.y+=.18*preTuck;foot.z+=.16*preTuck;
      foot.lerp(extended,scissor);
      if(wiped)foot.copy(hip.clone().add(v(s*.19,.25+.10*Math.sin(t*6+s),-.43+.13*Math.cos(t*5+s))));
      // Fins skim the moving face and knees flex when the rear foot would
      // otherwise bury itself unrealistically. Keep a small natural dip,
      // and never change deliberate fin lifts or aerial poses.
      if(paddling)foot.y-=.085;
      if(!paddling&&!air&&!r.crash&&r.duck<.12&&lift<.1){
        const q=foot.clone().applyQuaternion(riderGrp.quaternion).add(riderGrp.position);
        const deficit=r.sea.height(q.x,-q.z)+.045-q.y;
        const adjust=Surf.clamp(deficit/Math.max(.45,v(0,1,0).applyQuaternion(riderGrp.quaternion).y),0,.26);
        p.surfaceFlex=snap?adjust:mix(p.surfaceFlex||0,adjust,Math.min(1,dt*15));
        foot.y+=p.surfaceFlex;
      }else p.surfaceFlex=0;
      const legHint=v(s*(.105+invert*.10)+shift*.7,.125-.09*lift-.065*poseState.trimLegs+.05*crouch+(air?.12:0)+kick*.5,-.59+fore*.4);
      if(planing){
        // Keep grounded knee flex in each leg's anatomical sagittal
        // plane. A raised fin should flex toward the rider's back,
        // rather than rotate the entire shin sideways like a frog kick.
        const sagittal=hip.clone().add(v(s*.028,-.54,-.40));
        legHint.lerp(sagittal,.67+.29*poseState.trimLegs);
      }
      if(air&&['forward','reverse','backflip','ars'].includes(r.airTrick))legHint.copy(hip.clone().add(v(s*.09,-.62,-.16)));
      if(wiped)legHint.copy(hip.clone().add(v(s*.26,-.10,-.29)));
      if(air&&r.airTrick==='invert'){
        // A constant non-collinear anatomical pole avoids a knee flipping
        // to the opposite solution while recovering from the wide scissor.
        legHint.copy(hip.clone().add(v(s*.53,.68,.12)));
        legHint.lerp(hip.clone().add(v(s*.085,-.58,-.27)),preTuck*.78);
      }
      const thighLen=human?human.rest['thigh_'+side].dir.length()*.94:.355,shinLen=human?human.rest['calf_'+side].dir.length()*.94:.373;
      let [knee,ankle]=riderGrp.userData.ik(hip,foot,legHint,thighLen,shinLen);
      let groundedTuck=planing?Math.max(poseState.trimLegs*.80,lift*.90):0;
      if(groundedTuck>.001){
        // A grounded fin tuck must remain above the measured face as
        // the board banks. Test each candidate flex against the water;
        // a real shoulder slope sometimes requires the original trim.
        const oldK=knee.clone(),oldA=ankle.clone(),oldThigh=oldK.clone().sub(hip).normalize(),oldShin=oldA.clone().sub(oldK).normalize();
        const angle=.24+(s>0?.48:.72)*poseState.trimLegs+.92*lift;
        const clearance=p=>{const q=p.clone().applyQuaternion(riderGrp.quaternion).add(riderGrp.position);return q.y-r.sea.height(q.x,-q.z);};
        let chosen=0;
        for(const f of [1,.75,.5,.25]){
          const w=groundedTuck*f,thigh=oldThigh.clone().lerp(v(s*.08,-.035,-1).normalize(),w).normalize();
          const shin=oldShin.clone().lerp(v(s*.04,Math.sin(angle),-Math.cos(angle)).normalize(),w).normalize();
          const k=hip.clone().addScaledVector(thigh,thighLen),a=k.clone().addScaledVector(shin,shinLen);
          if(clearance(k)>=Math.min(.025,clearance(oldK)-.008)&&clearance(a)>=Math.min(.055,clearance(oldA)-.008)){
            knee=k;ankle=a;chosen=w;break;
          }
        }
        groundedTuck=chosen;
      }
      if(spinTuck>.001){
        // Anatomical tuck: keep thighs trailing along the deck, knees
        // slightly ventral (towards the water), and flex the shins BACK
        // toward the dorsal side of the body. Blend directions, not joint
        // positions, so the femur and tibia never shorten or hyperextend.
        const thigh=knee.clone().sub(hip).normalize().lerp(v(s*.065,-.065,-1).normalize(),spinTuck).normalize();
        const baseShin=ankle.clone().sub(knee).normalize();
        const bent=v(s*.035,.98,.24).normalize();
        const shin=baseShin.lerp(bent,spinTuck).normalize();
        knee=hip.clone().addScaledVector(thigh,thighLen);
        ankle=knee.clone().addScaledVector(shin,shinLen);
      }
      riderGrp.userData.pose(p.leg,hip,knee,ankle);
      p.finGroup.position.z=ankle.distanceTo(knee);
      p.finGroup.quaternion.copy(p.leg.group.quaternion).multiply(p.leg.lower.quaternion).invert();
      p.finGroup.rotateY(Math.PI+s*.08+invert*s*.36);
      p.finGroup.rotateX(kick*2.1+.026+invert*s*.28-.72*lift-(!air?.54*poseState.trimLegs:0)-.22*aerialTuck-.48*spinTuck+s*L*.11+(planing&&lift<.1?.065*rise-.048*sink:0));
      if(Math.max(scissor,spinTuck)>.001){
        // Point the real fin down the extended shin, with its blade plane
        // following the leg instead of staying fixed to the board.
        const shin=ankle.clone().sub(knee).normalize(),normal=v(0,1,0);
        const lateral=v(1,0,0);
        let right;
        if(spinTuck>.001){
          right=lateral.addScaledVector(shin,-lateral.dot(shin)).normalize();
          normal.copy(shin).cross(right).normalize();
        }else{
          normal.addScaledVector(shin,-normal.dot(shin)).normalize();
          right=normal.clone().cross(shin).normalize();
        }
        if(normal.lengthSq()>.001&&right.lengthSq()>.001){
          const desired=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,normal,shin));
          const parentQ=p.leg.group.quaternion.clone().multiply(p.leg.lower.quaternion);
          p.finGroup.quaternion.slerp(parentQ.invert().multiply(desired),Math.max(scissor,spinTuck));
        }
      }
      if(human){
        human.segment('thigh_'+side,hip,knee);
        human.segment('calf_'+side,knee,ankle);
        const finQ=p.leg.group.quaternion.clone().multiply(p.leg.lower.quaternion).multiply(p.finGroup.quaternion);
        const footDir=v(0,0,1).applyQuaternion(finQ);
        human.segment('foot_'+side,ankle,ankle.clone().addScaledVector(footDir,human.rest['foot_'+side].dir.length()));
      }
    }
    headGrp.position.y=.285+(r.inTube?-.022:air?-.01:.03);
    headGrp.rotation.set(pitch*.40-.09+recover*.12+.06*crouch,-L*.62-.45*cut-.065*Math.sin(t*1.7),-bank*.38-L*.09);
    if(human){
      // Human neck/head extends from prone into forward gaze. The neck
      // raises first, then the head articulates separately to read the lip.
      const qNeck=torso.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v(1,0,0),(-.42-.10*drive+.10*crouch-(planing?.045*rise-.028*sink:0))));
      const origin=human.torsoMap('neck_01',torso),end=origin.clone().add(human.rest.neck_01.dir.clone().applyQuaternion(qNeck));
      human.rigid('neck_01',origin,qNeck);
      const qHead=torso.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.91+poseState.arch*.27+pitch*.18+.15*spinTuck+.12*preTuck,-L*.61-.38*cut+poseState.look,-bank*.31,'YXZ')));
      human.rigid('head',end,qHead);
      human.mesh.updateMatrixWorld(true);
    }
  };
  draw.root=riderGrp;
  draw.anchors=()=>{
    riderGrp.updateMatrixWorld(true);
    const out=[];
    if(human){
      for(const n of ['head','neck_01','spine_03','pelvis','upperarm_l','upperarm_r','calf_l','calf_r']){
        const b=human.rest[n].bone;out.push(b.getWorldPosition(new THREE.Vector3()));
      }
    }
    // Visible chest/head, hips, both arms and the nose of the board.
    // Using the transformed rig rather than a high point makes camera
    // tests sensitive to the lower player and board during a roll.
    if(human&&previous?.airTrick==='invert'&&previous.airStyle>.05){
      for(const name of ['head','spine_03','pelvis','lowerarm_l','lowerarm_r'])out.push(human.rest[name].bone.getWorldPosition(new THREE.Vector3()));
      out.push(riderGrp.localToWorld(new THREE.Vector3(0,.10,.56)));
      for(const name of ['thigh_l','calf_l','calf_r'])out.push(human.rest[name].bone.getWorldPosition(new THREE.Vector3()));
    }else for(const p of [[0,.34,.54],[0,.28,.23],[0,.22,-.19],[-.17,.16,.12],[.17,.16,.12],[0,.10,.56],[0,.16,-.48],[-.13,.15,-.72],[.13,.15,-.72]])
      out.push(riderGrp.localToWorld(new THREE.Vector3(...p)));
    for(const pair of riderGrp.userData.pairs)out.push(pair.finGroup.localToWorld(new THREE.Vector3(0,.025,previous?.airTrick==='invert'?.30:.16)));
    const board=riderGrp.userData.board;
    for(const side of [-1,1])out.push(board.localToWorld(new THREE.Vector3(side*.24,.065,-.60)));
    return out;
  };
  return draw;
}
