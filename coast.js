function coast(scene,options={}) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(450, 36, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);}`,
      fragmentShader: `varying vec3 dir;
 float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.zyx+29.);return fract((q.x+q.y)*q.z);}
 float value(vec2 p){vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);}
 float fbm(vec2 p){
   return value(p)*.55+value(p*2.03+13.)*.25+value(p*4.13+29.)*.13+value(p*8.17+41.)*.07;
 }
 void main(){
 vec3 d=normalize(dir);
 // Compact analytic atmosphere: longer low-altitude optical path,
 // wavelength-selective Rayleigh scatter and a narrower Mie sun halo.
 float altitude=max(.015,d.y+.035);
 float airMass=1./(altitude+.14);
 float sunDot=dot(d,normalize(vec3(.62,.34,-.76)));
 float rayleigh=.75*(1.+sunDot*sunDot);
 float g=.76,mie=(1.-g*g)/pow(max(.045,1.+g*g-2.*g*sunDot),1.5);
 vec3 tau=vec3(.115,.24,.49)*airMass;
 vec3 scattered=(1.-exp(-tau))*vec3(.46,.67,.94)*rayleigh;
 vec3 horizon=vec3(.73,.83,.87)*(1.-exp(-airMass*.23));
 vec3 c=mix(vec3(.22,.42,.67),horizon,smoothstep(1.6,5.6,airMass))+scattered*.43;
 c+=vec3(.26,.18,.10)*mie*.075*(1.-exp(-airMass*.8));
 c+=vec3(3.1,2.5,1.65)*smoothstep(.99985,.99994,sunDot);
 // Broad cumulus clusters, billowing sunlit edges and shadowed bases.
 vec2 p=d.xz/max(.10,d.y+.07)*vec2(1.18,1.36);
 vec2 wind=vec2(fbm(p*.72+3.),fbm(p*.69+61.))-.5;
 p+=wind*.77;
 float n=fbm(p), larger=fbm(p*.53+13.);
 float density=n*.72+larger*.23+value(p*16.1+37.)*.05;
 float cover=smoothstep(.50,.555,density)*smoothstep(.035,.14,d.y);
 float sunSide=fbm(p+vec2(.075,-.085));
 float shade=clamp(.52+(density-sunSide)*4.2+smoothstep(.48,.74,density)*.34,0.,1.);
 vec3 cloud=mix(vec3(.58,.71,.83),vec3(1.,.99,.97),shade);
 c=mix(c,cloud,cover);
 gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);}`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  let seed = 913;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  // Tileable sandstone albedo and height detail. A few different scales
  // of sedimentary bands, grains and pitted erosion, not a flat block color.
  function sandstoneMaterial(){
    const size=256,albedo=new Uint8Array(size*size*4),heights=new Uint8Array(size*size*4);
    const hash=(x,y)=>{let n=Math.imul(x+71,374761393)^Math.imul(y+53,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;};
    const mix=(a,b,t)=>a+(b-a)*t;
    const noise=(u,v,px,py)=>{
      let x=u*px,y=v*py,i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j;
      fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
      const h=(a,b)=>hash((a%px+px)%px,(b%py+py)%py);
      return mix(mix(h(i,j),h(i+1,j),fx),mix(h(i,j+1),h(i+1,j+1),fx),fy);
    };
    const clamp=x=>Math.max(0,Math.min(255,Math.round(x)));
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/size,v=y/size,k=4*(y*size+x);
      const low=noise(u,v,4,5),weather=noise(u,v,12,10),grain=noise(u,v,104,96);
      const bedding=noise(u,v,4,31),thin=noise(u,v,7,64);
      const band=.52*bedding+.28*thin+.20*low;
      const pit=Math.max(0,(.22-noise(u,v,43,37))*1.9);
      const sediment=(band-.5)*58+(weather-.5)*31+(grain-.5)*19-pit*44;
      albedo[k]=clamp(227+sediment);albedo[k+1]=clamp(219+sediment*.9);albedo[k+2]=clamp(205+sediment*.78);albedo[k+3]=255;
      const h=clamp(139+(band-.5)*92+(grain-.5)*51+(weather-.5)*30-pit*98);
      heights[k]=heights[k+1]=heights[k+2]=h;heights[k+3]=255;
    }
    function texture(data,color){
      const t=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
      t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;
      t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;
      if(color)t.encoding=THREE.sRGBEncoding;t.needsUpdate=true;return t;
    }
    return new THREE.MeshStandardMaterial({map:texture(albedo,true),bumpMap:texture(heights,false),bumpScale:.10,roughness:.91,metalness:0});
  }
  // Rounded and chipped sandstone masonry rather than rectangular LEGO.
  function hewnBlock(){
    const g=new THREE.BoxGeometry(1,1,1,6,4,6),a=g.attributes.position;
    for(let i=0;i<a.count;i++){
      const p=new THREE.Vector3().fromBufferAttribute(a,i),inner=p.clone().clampScalar(-.427,.427),n=p.clone().sub(inner);
      p.copy(inner).add(n.normalize().multiplyScalar(.073));
      const chip=.027*Math.sin(p.x*14+p.y*11+p.z*13)+.014*Math.sin(p.x*31-p.y*26+p.z*22);
      const facet=.035*Math.sin(p.y*4+p.z*5);
      p.addScaledVector(n,chip+facet);a.setXYZ(i,p.x,p.y,p.z);
    }
    g.computeVertexNormals();return g;
  }
  // Batch sandstone strata, coastal houses, railings and foliage separately.
  const box = new THREE.BoxGeometry(),
    block = hewnBlock(),
    cliff = new THREE.DodecahedronGeometry(1,1),
    rock = new THREE.DodecahedronGeometry(1, 0),
    pine = new THREE.ConeGeometry(1, 1, 8),
    leaf = new THREE.IcosahedronGeometry(1,1),
    roof = new THREE.BufferGeometry();
  // A true sloping hipped roof with a low ridge; orientation is inherited
  // from each house rather than a stack of rectangular blocks.
  roof.setAttribute('position',new THREE.Float32BufferAttribute([
    -.5,0,-.5,.5,0,-.5, .5,0,.5,-.5,0,.5,-.28,1,0,.28,1,0
  ],3));
  roof.setIndex([0,4,5,0,5,1,1,5,2,2,5,4,2,4,3,3,4,0,0,1,2,0,2,3]);
  roof.computeVertexNormals();
  const stone=sandstoneMaterial();
  const pending=[];
  // Author-authored CC0 scan maps: sRGB albedo and linear tangent-space
  // normal / roughness. Keep procedural fallback for offline/test loading.
  function pbr(material,id,scale=1){
    if(typeof document==='undefined')return;
    const loader=new THREE.TextureLoader();
    const task=Promise.all(['albedo','normal','roughness'].map(async key=>{
      const tex=await loader.loadAsync('textures/'+id+'_'+key+'.webp');
      tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=4;
      tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
      tex.encoding=key==='albedo'?THREE.sRGBEncoding:THREE.LinearEncoding;
      if(id==='cliff')tex.repeat.set(1.55,1.45);return tex;
    })).then(([albedo,normal,roughness])=>{
      material.map=albedo;material.normalMap=normal;material.normalScale.set(scale,scale);
      material.roughnessMap=roughness;material.roughness=1;material.needsUpdate=true;
    }).catch(e=>console.warn('PBR fallback for '+id,e.message));
    pending.push(task);
  }
  // Wet porous surfaces: scan albedo/normal/roughness remain independent
  // PBR channels; a height-based wetness layer darkens and smooths the
  // splash zone. No texture duplication, extra downloads or geometry edits.
  function wetCoast(material,amount,level){
    material.customProgramCacheKey=()=> 'wet-coast-85:'+amount+':'+level;
    material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vCoastWorld;')
        .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 coastPoint=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          coastPoint=instanceMatrix*coastPoint;
        #endif
        vCoastWorld=(modelMatrix*coastPoint).xyz;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vCoastWorld;')
        .replace('#include <color_fragment>',`#include <color_fragment>
        float waterline=${level.toFixed(2)}+.20*sin(vCoastWorld.z*.38)+.11*sin(vCoastWorld.z*1.47+vCoastWorld.x*.8);
        float wetness=${amount.toFixed(2)}*(1.-smoothstep(waterline-.25,waterline+.70,vCoastWorld.y));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.49,.57,.60),wetness);`)
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,max(.20,roughnessFactor*.35),wetness);');
    };
    material.envMapIntensity=.72;
  }
  wetCoast(stone,.85,.30);pbr(stone,'stone',.92);

  // Break the repeating silhouette of rounded rocks/canopies so they
  // read as natural fractured shapes rather than plastic spheres.
  function weatherGeometry(g,amount,smooth=false){
    const a=g.attributes.position;
    for(let i=0;i<a.count;i++){
      const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
      const f=1+amount*(.60*Math.sin(x*7.3+y*4.8+z*6.7)+.40*Math.cos(x*10.9-y*8.3+z*5.5));
      a.setXYZ(i,x*f,y*f,z*f);
    }
    g.computeVertexNormals();
    if(smooth){
      const n=g.attributes.normal;
      for(let i=0;i<a.count;i++){
        const v=new THREE.Vector3().fromBufferAttribute(a,i).normalize();
        n.setXYZ(i,v.x,v.y,v.z);
      }
      n.needsUpdate=true;
    }
  }
  weatherGeometry(cliff,.18);weatherGeometry(rock,.22);weatherGeometry(leaf,.22,true);
  const groups = new Map(),
    obj = new THREE.Object3D();
  function put(g, x, y, z, w, h, d, color, rotation = 0, tilt = 0) {
    obj.position.set(x, y, -z);
    obj.scale.set(w, h, d);
    obj.rotation.set(tilt, rotation, 0);
    obj.updateMatrix();
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push([obj.matrix.clone(), new THREE.Color(color).multiplyScalar(0.80 + random() * 0.22)]);
  }
  // Norfolk Island pines have open horizontal whorls; coastal gums
  // and banksia shrubs are asymmetrical rounded canopies instead.
  function tree(x,y,z,h,type=random()){
    if(type<.52){
      put(box,x,y+h*.48,z,.095+h*.018,h*.96,.095+h*.018,0x665346);
      const wind=(random()-.5)*.38;
      for(let i=0;i<8;i++){
        const f=i/8,w=h*(.19*(1-f)+.024);
        const cy=y+h*(.26+.083*i),cx=x+wind*f;
        for(let k=0;k<4;k++){
          const angle=k*Math.PI*.5+i*.83;
          put(leaf,cx+Math.cos(angle)*w*.53,cy+(random()-.5)*h*.025,z+Math.sin(angle)*w*.53,
            w*.61,h*(.025+.015*(1-f)),w*.48,[0x274b36,0x416344,0x31553d][(i+k)%3],angle,.10*(random()-.5));
        }
      }
      put(pine,x+wind,y+h*.92,z,h*.037,h*.17,h*.037,0x365638);
    }else{
      put(box,x,y+h*.38,z,.12+h*.018,h*.76,.12+h*.018,type>.84?0x9d9480:0x675543,0,.13);
      for(let k=0;k<7;k++){
        const a=k*2.399,rad=h*(.11+.12*random()),yr=h*(.63+.27*random());
        put(leaf,x+Math.cos(a)*rad,y+yr,z+Math.sin(a)*rad,
          h*(.13+.075*random()),h*(.10+.07*random()),h*(.12+.09*random()),
          [0x4d7048,0x677f4b,0x436c4b,0x83965d][k%4],a,.14);
      }
    }
  }
  function bush(x,y,z,r){
    for(let k=0;k<3;k++){
      const a=k*2.1+random()*.6;
      put(leaf,x+Math.cos(a)*r*.48,y+r*.18,z+Math.sin(a)*r*.48,
        r*(.62+random()*.26),r*(.33+random()*.27),r*.66,[0x4d6e37,0x657e44,0x85934b][k],a,.10);
    }
  }
  function house(x,y,z,w){
    const d=w*(.63+random()*.27),floors=random()<.48?1:2,h=floors*1.73+.35;
    const walls=[0xf4dfbd,0xece4d6,0xd5c7b3,0xebd9c5,0xe7e5db];
    const roofs=[0xa85a45,0x795e58,0x846e63,0x625d56,0xb77451];
    const wall=walls[Math.floor(random()*walls.length)],top=roofs[Math.floor(random()*roofs.length)];
    const modern=random()<.30;
    put(box,x,y+h*.50,z,w,h,d,wall);
    if(modern){
      put(box,x,y+h+.12,z,w+.36,.24,d+.35,0x7c766d);
      put(box,x+w*.11,y+h+.55,z-d*.06,w*.54,.82,d*.54,wall);
      put(box,x+w*.11,y+h+1.0,z-d*.06,w*.61,.15,d*.61,top);
    }else{
      put(roof,x,y+h,z,w+.58,.82+random()*.55,d+.58,top);
      if(random()<.38)put(box,x+w*.28,y+h+.67,z+d*.14,.43,1.2,.48,0xe5d5b9);
    }
    // Street- and sea-facing glazing, with reveal and contrasting trim.
    for(let k=0;k<floors;k++){
      for(let i=0;i<3;i++){
        const zx=z+d*(i-1)/3.2, yy=y+.87+k*1.73;
        put(box,x-w*.5-.026,yy,zx,.085,1.07,d*.214,0xece5d5);
        put(box,x-w*.5-.079,yy,zx,.07,.91,d*.177,0x38556a);
        put(box,x-w*.5-.127,yy,zx,.052,.91,.048,0xadb9b8);
      }
      for(let i=0;i<3;i++){
        const xx=x+w*(i-1)/3.2,yy=y+.87+k*1.73;
        put(box,xx,yy,z-d*.5-.056,w*.19,.94,.12,0x40596a);
      }
    }
    if(floors>1){
      const by=y+1.8;
      put(box,x-w*.5-.43,by,z,.98,.17,d*.78,0xe3d9c6);
      put(box,x-w*.5-.91,by+.84,z,.05,.063,d*.78,0xf1ecdf);
      for(let i=0;i<5;i++)put(box,x-w*.5-.91,by+.43,z+d*.78*(i/4-.5),.055,.84,.055,0xdedbd0);
    }
  }
  // Legacy procedural ocean reflected from a shore-parallel wall.
  // CFD uses a different, measured reflecting wall at z=-6 below.
  // Keeping the legacy masonry in CFD mode made the incident main swell
  // visually crash into another wall instead of running onto the beach.
  if(!options.cfd){
  for (let row = 0; row < 7; row++) {
    for (let z = -20; z < 220;) {
      const len = 1.3 + random() * 2.9;
      put(
        block,
        16.18 + row * 0.26 + random() * 0.46,
        row * 0.82 - 0.62 + (random()-.5)*.09,
        z + len * 0.5,
        3,
        0.80 + random()*.045,
        len - (0.025+random()*.075),
        (row===0?[0x9a9386,0xb2a395,0xc7b39c]:[0xf3debf,0xffedcc,0xe6d2bd,0xffefd9])[Math.floor(random()*(row===0?3:4))],
        random() * 0.04,
        random() * 0.04,
      );
      z += len;
    }
  }
  for (let z = -20; z < 215; z += 1.7) {
    put(
      cliff,
      14.8 + random() * 0.6,
      0.24 + random() * 0.33,
      z,
      0.76 + random(),
      0.5 + random(),
      1.4,
      0xcbc1a8,
      random() * 4,
    );
    put(box, 17.1, 5.28, z, 0.074, 1.25, 0.074, 0xf9e2bc);
    if (random() < 0.20) tree(20 + random() * 5, 4.4, z, 4.5 + random() * 6);
    if(random()<.73)bush(19.3+random()*2,4.8,z,1.1+random()*.5);
    put(leaf,21,4.2,z,3.2,1.65,3.1,0x6b7746,random());
  }
  for (let i = 0; i < 3; i++) put(box, 17.1, 5.06 + i * 0.41, 97, 0.076, 0.061, 235, 0xfde8bb);
  }
  // The CFD tank has a real cross-shore reflecting breakwall at
  // z=-6 m in simulation coordinates, unlike the older shore-parallel
  // wall. Put the water-facing rock face at that exact world boundary.
  if(options.cfd&&typeof CFDWave!=='undefined'){
    const physical=options.wall,wallZ=CFDWave.worldZ(-6);
    const slope=physical?.slope||0,angle=Math.atan(slope),cos=Math.cos(angle),sin=Math.sin(angle);
    const lo=physical?CFDWave.worldX(physical.rawX0):CFDWave.scale>1.3?Math.min(-36,CFDWave.worldX(-13.75)):CFDWave.worldX(-10.6),hi=(options.shoreX??15)+1.5;
    const along=(hi-lo)/cos,rockX=(s,d)=>lo+s*cos+d*sin;
    const rockZ=(s,d)=>wallZ+s*sin-d*cos;
    const place=(g,s,y,d,w,h,depth,color,rot=0,tilt=0)=>put(g,rockX(s,d),y,rockZ(s,d),w,h,depth,color,angle+rot,tilt);
    for(let row=0;row<4;row++)for(let s=row*.35;s<along;){
      const len=Math.min(1.55+random()*1.6,along-s),d=2.2+row*.16;
      place(block,s+len*.5,row*.79-.66,d*.5+.035,len-.04,.78,d,
        [0xaaa29a,0xc5b8a5,0xdec9ab,0xe4d4ba][row],(random()-.5)*.035,(random()-.5)*.035);
      s+=len;
    }
    for(let s=0;s<along;s+=1.1){
      place(cliff,s,.08+random()*.23,.25,.9+random()*.7,.5+random()*.65,.65+random()*.6,0xb6a994,random()*6.2);
      if(s>1)place(box,s,2.5,1.2,.075,.92,.075,0xded5bf);
    }
    for(let row=0;row<2;row++)place(box,along/2,2.65+row*.35,1.2,along,.068,.065,0xe6d9c5);
    // The tank's water mask stops exactly at the slanted rock face. A
    // rocky platform behind it fills the real breakwall footprint rather
    // than leaving a geometry hole through the rendered water.
    if(physical)place(block,along/2,-.95,8.1,along,2.0,16.2,0x988c79);
  }

  if(!options.cfd)for (let z=7; z<207; z+=10+random()*7) house(25+random()*3,4.4,z,6.0+random()*5);
  // A continuous coastal headland, not individual boulders in rows.
  // Cross sections share strip vertices; sandstone shelves rise out of
  // a pale pocket beach into a green cap with neighbourhood behind.
  // The northern sandstone headland has flat-ish benches separated by
  // stepped gullies, not a repeated row of round hills. This background
  // is well beyond the playable water domain.
  const bench=(x,a,b,w)=>.5*(Math.tanh((x-a)/w)-Math.tanh((x-b)/w));
  const terrainHeight=x=>8.6+12.9*bench(x,-93,-24,9.5)+8.1*bench(x,-4,62,8.4)
    +1.16*Math.sin(x*.123)+.82*Math.sin(x*.276+.9)+.32*Math.sin(x*.71);
  const coastline=x=>183+Math.sin(x*.031)*18+Math.sin(x*.073+1.4)*6+1.8*Math.sin(x*.19);
  const sandWidth=x=>16.5+8.6*(.5+.5*Math.sin(x*.047+1.7))+3.2*Math.sin(x*.12+.5);
  // World-space geological erosion: large headland coves and cut faces,
  // irregular ledges, vertical joints, and smaller weathered detail. Each
  // strip shares its vertices; no rows of isolated cubic rocks.
  const noise=(x,y)=>{
    const hash=(a,b)=>{const v=Math.sin(a*127.1+b*311.7)*43758.5453;return v-Math.floor(v);};
    const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
    return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v;
  };
  const clamp=x=>Math.max(0,Math.min(1,x)),lerp=(a,b,t)=>a+(b-a)*t;
  const cliffMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.93,side:THREE.DoubleSide,map:stone.map,bumpMap:stone.bumpMap,bumpScale:.18});
  const beachMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.88,side:THREE.DoubleSide,map:stone.map,bumpMap:stone.bumpMap,bumpScale:.035});
  // Procedural dry coastal heath (tileable, sRGB albedo + linear height).
  // Brown gaps between low scrub break up the headland cap and dunes.
  function heathMaps(){
    const n=128,albedo=new Uint8Array(n*n*4),height=new Uint8Array(n*n*4);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const u=i/n*Math.PI*2,v=j/n*Math.PI*2,k=4*(j*n+i);
      const coarse=.51+.17*Math.sin(u*3+2*Math.sin(v*2))+.14*Math.cos(v*5+Math.sin(u*4)*2.2);
      const tuft=.5+.17*Math.sin(u*17+v*11)+.14*Math.cos(u*23-v*14)+.1*Math.sin(u*41+v*37);
      const green=clamp((coarse+.21*tuft-.39)*3.2),dry=clamp(tuft);
      albedo[k]=Math.round(lerp(196,208,green)+dry*16);
      albedo[k+1]=Math.round(lerp(164,223,green)+dry*15);
      albedo[k+2]=Math.round(lerp(111,135,green)+dry*19);albedo[k+3]=255;
      const h=Math.round(105+green*52+tuft*76);
      height[k]=height[k+1]=height[k+2]=h;height[k+3]=255;
    }
    const tex=(d,srgb)=>{const t=new THREE.DataTexture(d,n,n,THREE.RGBAFormat);t.wrapS=t.wrapT=THREE.RepeatWrapping;
      t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;
      t.encoding=srgb?THREE.sRGBEncoding:THREE.LinearEncoding;t.needsUpdate=true;return t;};
    return {map:tex(albedo,true),bumpMap:tex(height,false)};
  }
  const capMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide,...heathMaps(),bumpScale:.14});
  // The scan is a weathered dark-colored cliff. Regrade the far rock
  // in linear light toward warm Sydney sandstone, retaining its
  // photographic grain and the normal/roughness detail.
  cliffMaterial.color.setRGB(1.12,1.04,1.0);
  cliffMaterial.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\n diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.73)) * vec3(1.10,1.015,0.93);');
  };
  cliffMaterial.customProgramCacheKey=()=> 'coastal-sandstone-warm-v2';
  wetCoast(cliffMaterial,.80,.20);wetCoast(beachMaterial,.92,.14);
  pbr(cliffMaterial,'cliff',1.18);pbr(beachMaterial,'sand',.55);
  // Shoreline is x≈15 in the physics coordinate system. The incident
  // swell travels +x and z follows the beach, away from the cross-shore
  // rock wall. A continuous sloping sand beach makes that direction
  // unambiguous, including when the phone camera looks down the line.
  const shoreX=z=>(options.shoreX??15)+.22*Math.sin(z*.047)+.10*Math.sin(z*.15);
  if(options.cfd){
    const vertices=[],colors=[],uv=[],indices=[],groups=[[],[]];
    const sections=[[-.55,-.19],[.10,.035],[.8,.13],[2,.28],[4,.54],[7,.82],[10,1.08],[13,1.37],[17,1.86],[21,2.27],[28,3.05],[44,3.6]];
    const rows=221,cols=sections.length;
    for(let i=0;i<rows;i++){
      const z=-25+i*1.25,edge=shoreX(z);
      for(let j=0;j<cols;j++){
        const [dx,dy]=sections[j],rise=clamp(dx/16);
        const x=edge+dx,y=dy+rise*(.17*Math.sin(z*.11+dx*.24)+.11*Math.sin(z*.33));
        vertices.push(x,y,-z);uv.push(x*.17,z*.17);
        const dry=clamp((dx+.3)/4.1),grass=clamp((dx-12+(noise(z*.15,dx*.35)-.5)*3.8)/9);
        const c=new THREE.Color(0xbba989).lerp(new THREE.Color(0xffe9c0),dry).lerp(new THREE.Color(0x8fa369),grass);
        c.multiplyScalar(.93+.10*noise(z*.15,dx*.35));colors.push(c.r,c.g,c.b);
        if(i<rows-1&&j<cols-1){const k=i*cols+j;groups[j<8?0:1].push(k,k+1,k+cols,k+1,k+cols+1,k+cols);}
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(groups.flat());g.addGroup(0,groups[0].length,0);g.addGroup(groups[0].length,groups[1].length,1);g.computeVertexNormals();
    const beach=new THREE.Mesh(g,[beachMaterial,capMaterial]);beach.name='Shoreward sandy beach (+x)';scene.add(beach);
    for(let z=1;z<220;z+=4.5+random()*2){
      bush(shoreX(z)+15.8,1.68,z,.7+random()*.8);
      if(random()<.38)tree(shoreX(z)+19.5,2.1,z,3.8+random()*5);
      if(random()<.28)house(shoreX(z)+26,2.8,z,5+random()*4);
      if(random()<.18)put(cliff,shoreX(z)+11.5,1.16,z,.6+random(),.4+random()*.45,.7+random(),0xc6b39a,random()*5);
    }
  }

  function terrain(layer){
    const near=layer===0,nx=near?(options.cfd?321:241):101,sub=near?(options.cfd?6:5):1,nz=near?12*sub+1:15,lo=-210,hi=105;
    const pos=[],cols=[],uv=[],stripIndices=[[],[],[]];
    const heights=[-.40,.015,.19,.21,.32,.41,.50,.61,.72,.83,.97,1.025,.95];
    const depths=[-1,-.70,-.13,0,.006,.018,.032,.048,.078,.13,.33,1.12,3.1];
    for(let i=0;i<nx;i++){
      const x=lerp(lo,hi,i/(nx-1));
      const h=near?terrainHeight(x):20+9*Math.sin(x*.033+layer)+5*Math.sin(x*.082+layer*2)+2.8*Math.sin(x*.16);
      const z=near?coastline(x):229+layer*46+Math.sin(x*.035+layer)*30+Math.sin(x*.075)*10;
      for(let j=0;j<nz;j++){
        const f=j/(nz-1);let yy,zz,c,tx,ty;
        if(near){
          const band=Math.min(11,Math.floor(j/sub)),u=j/sub-band;
          const height=lerp(heights[band],heights[band+1],u),d=lerp(depths[band],depths[band+1],u);
          const beach=j<=3*sub,grass=j>=10*sub;
          if(beach){
            const t=j/(3*sub);
            yy=lerp(-.40,1.12,Math.pow(t,.82))+.11*Math.sin(x*.38+t*6)*t+.06*(noise(x*.9,t*9)-.5);
            zz=z+sandWidth(x)*d;
            const wet=clamp(t*2.4),a=new THREE.Color(0xc7b599),b=new THREE.Color(0xffe8c3);
            c=a.lerp(b,wet).multiplyScalar(.91+.15*noise(x*.56,t*8));
            tx=x/13.5+(noise(x*.047,0)-.5)*.18;ty=(1.12+zz-z)/10.5;
          }else{
            // Fractured columns run vertically and intersect level bedding.
            // Coarse joints change width and depth from one outcrop to
            // the next, so the scan isn't just a wavy horizontal stripe.
            const ridge=noise(x*.18,height*1.55),jointPhase=x*.42+noise(x*.069,height*.83)*4.2;
            const crack=Math.pow(Math.max(0,1-Math.abs(Math.sin(jointPhase))),4.6);
            const seam=crack*(.45+.55*noise(x*.21,height*4.6));
            // Sedimentary beds run at nearly constant *absolute* elevations:
            // they must not undulate with the height of each headland.
            const strata=h*height*1.43+noise(x*.049,0)*1.05;
            const ledge=Math.sin(strata),shelf=Math.tanh(ledge*2.5);
            const rough=(ridge-.5)*7.7+(noise(x*.71,height*11)-.5)*1.55;
            const footBlend=clamp((j-3*sub)/sub),cap=clamp((j-9.6*sub)/(2*sub));
            yy=lerp(1.12,h*height,footBlend)+footBlend*(.12*Math.sin(x*.71+height*4.2)+.24*(noise(x*.38,height*8)-.5));
            zz=z+sandWidth(x)*d+footBlend*(rough+seam*5.7+1.15*shelf)*(1-.73*cap);
            // Cliff scan already contains ochre strata; only subtly tint
            // each outcrop and its eroded shadows, not uniformly orange.
            if(grass)c=new THREE.Color(0xc1ce82).lerp(new THREE.Color(0x6a8550),clamp(noise(x*.19,height*8)*1.25));
            else{
              const weather=clamp(noise(x*.13,height*2.8)*1.3-.15);
              const wet=1-.27*(1-clamp((yy-1.12)/3.2));
              c=new THREE.Color(0xffefd7).lerp(new THREE.Color(0xc8c0ad),weather)
                .multiplyScalar(wet*(.85+.31*ridge+.11*ledge-.48*seam));
            }
            tx=x/12.2+(noise(x*.08,height*1.6)-.5)*.30;ty=yy/11.8+(noise(x*.047,0)-.5)*.20;
          }
        }else{
          const ridge=Math.sin(Math.PI*Math.pow(f,.72)),detail=noise(x*.15,f*6);
          yy=-1+h*ridge+(detail-.5)*4*ridge;zz=z+f*(60+layer*11);
          c=new THREE.Color(layer===1?0x597d70:0x789aa9).multiplyScalar(.82+.23*ridge+.12*detail);
          tx=x*.145;ty=yy*.23+zz*.035;
        }
        pos.push(x,yy,-zz);cols.push(c.r,c.g,c.b);uv.push(tx,ty);
        if(i<nx-1&&j<nz-1){const k=i*nz+j,m=near?(j<3*sub?0:j<10*sub?1:2):0;stripIndices[m].push(k,k+1,k+nz,k+1,k+nz+1,k+nz);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    const indices=stripIndices.flat();g.setIndex(indices);g.computeVertexNormals();
    let material;
    if(near){let offset=0;stripIndices.forEach((ix,k)=>{g.addGroup(offset,ix.length,k);offset+=ix.length;});material=[beachMaterial,cliffMaterial,capMaterial];}
    else material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide});
    const m=new THREE.Mesh(g,material);m.name=near?'Continuous sandstone headland':'Atmospheric headland '+layer;scene.add(m);
    if(near){
      // Place scrub on the actual upper ledge vertices rather than on
      // a detached decorative plane. The cliff foot and beach are clear.
      const saved=seed;seed=31917;
      for(let i=5;i<nx-5;i+=3){
        const x=pos[3*i*nz],patch=noise(x*.12,1.9);
        if(patch<(options.cfd?.29:.38))continue;
        const j=10*sub-2+Math.floor(random()*5),k=3*(i*nz+j);
        const size=options.cfd?.64+random()*1.18:.46+random()*.78;
        bush(pos[k],pos[k+1]-.04,-pos[k+2]-.17,size);
        if(patch>.7)bush(pos[k]+.72,pos[k+1]-.1,-pos[k+2]-.27,size*.64);
      }
      // Real protruding weathered sandstone buttresses, on the inland
      // headland only; nothing is inserted into the recorded wave tank.
      if(options.cfd)for(let i=4;i<nx-4;i+=4){
        const x=pos[3*i*nz],patch=noise(x*.22,2.7);
        if(patch<.42)continue;
        const j=4*sub+Math.floor(random()*5*sub),k=3*(i*nz+j);
        const w=1.15+random()*2.2,hh=.7+random()*1.7;
        put(cliff,pos[k],pos[k+1],-pos[k+2]-.10,w,hh,1.0+random()*1.3,
          [0xc8aa86,0xd7bd9b,0xe0c9a6,0xbda78c][Math.floor(random()*4)],(random()-.5)*.7,(random()-.5)*.22);
        if(j>=8*sub&&random()<.38)bush(pos[k]+.3,pos[k+1]+hh*.48,-pos[k+2]-.1,.45+random()*.7);
      }
      seed=saved;
    }
  }
  terrain(2);terrain(1);terrain(0);
  // The distant pocket beach has an irregular wet-sand edge. A narrow,
  // animated swash lace visually connects the textured beach to the sea.
  // It is outside the playable wedge, not an artificial obstacle.
  {
    const p=[],uv=[],ix=[],cols=241,rows=5;
    for(let i=0;i<cols;i++){
      const x=lerp(-210,105,i/(cols-1)),z=coastline(x),w=sandWidth(x);
      const edge=z-w*.818+.25*Math.sin(x*.38)+.14*Math.sin(x*1.2);
      for(let j=0;j<rows;j++){
        const f=j/(rows-1);p.push(x,.025+f*.12,-(edge+(f-.50)*1.8));uv.push(x,f);
        if(i<cols-1&&j<rows-1){let k=i*rows+j;ix.push(k,k+1,k+rows,k+1,k+rows+1,k+rows);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);
    const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
      uniforms:{time:{value:0}},
      vertexShader:`varying vec2 vUV;void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform float time;varying vec2 vUV;
      void main(){float x=vUV.x,f=vUV.y;
        float tip=.43+.14*sin(x*.71-time*.58)+.09*sin(x*1.91+time*.72);
        float edge=1.-smoothstep(.09,.23,abs(f-tip));
        float breakup=.68+.19*sin(x*5.2+f*9.)+.12*sin(x*9.7-f*11.);
        float opacity=edge*breakup*.68*smoothstep(.00,.10,f)*(1.-smoothstep(.8,1.,f));
        gl_FragColor=vec4(.78,.88,.91,opacity);
      }`});
    const mesh=new THREE.Mesh(g,mat);mesh.name='Distant shoreline wash';mesh.renderOrder=1;scene.add(mesh);
    scene.userData.shoreline=mat;
  }
  if(options.cfd){
    const p=[],uv=[],ix=[],n=221;
    for(let i=0;i<n;i++){
      const z=-25+i*1.25,x=shoreX(z);
      for(let j=0;j<5;j++){
        const f=j/4; p.push(x-.75+f*1.45,.026+f*.12,-z);uv.push(z,f);
        if(i<n-1&&j<4){const k=i*5+j;ix.push(k,k+1,k+5,k+1,k+6,k+5);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);
    const mat=scene.userData.shoreline.clone();mat.uniforms.time=scene.userData.shoreline.uniforms.time;
    const wash=new THREE.Mesh(g,mat);wash.name='Shoreward swash (+x)';wash.renderOrder=1;scene.add(wash);
  }

  for(let x=-163;x<53;x+=3.9){
    const z=coastline(x),h=terrainHeight(x);
    if(random()<.56){
      const s=.5+random()*1.6;
      put(cliff,x,.28+s*.29,z-sandWidth(x)*.25+s*.2,s*1.56,s*.80,s*.76,0xe7d5bb,random()*6.2,.4*(random()-.5));
    }
    if(random()<.55)for(let i=0;i<3;i++){
      const s=.14+random()*.39;
      put(cliff,x+(random()-.5)*2,.22+s*.18,z-sandWidth(x)*(.20+random()*.26),s*1.4,s*.65,s,0xd6c3a4,random()*6.2);
    }
    bush(x,h*.98,z+sandWidth(x)*.42,1.05+random()*1.15);
    if(random()<.52)tree(x+(random()-.5)*2,h*.99,z+sandWidth(x)*.60+random()*3,3.0+random()*5.5);
    if(random()<.42&&x>-140)house(x+random()*1.4,h*.99,z+sandWidth(x)*.85+random()*5,4.9+random()*2.6);
    if(random()<.66)bush(x,h*.99,z+sandWidth(x)*.78,1.5+random());
  }
  // Densely planted pockets of low heath at the dry cap between
  // buildings. Use the terrain surface rather than floating spheres;
  // a separate deterministic seed leaves all existing placement intact.
  const savedSeed=seed;seed=73619;
  for(let x=-188;x<83;x+=3.2+random()*2.3){
    const z=coastline(x),h=terrainHeight(x),w=sandWidth(x);
    if(noise(x*.12,2.0)>.34){
      const r=.85+random()*1.25;
      bush(x,h*.99-.24,z+w*(.58+random()*.25),r);
      if(random()<.45)bush(x+1.3,h*.985,z+w*(.79+random()*.19),r*.78);
    }
  }
  seed=savedSeed;
  // A small repeatable leaf albedo, modulated by the varied instance
  // tints, breaks up each stylized canopy with light and shadow foliage.
  function foliageMap(){
    const size=128,data=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/size*Math.PI*2,v=y/size*Math.PI*2;
      // Small leaf clusters with irregular directional highlights,
      // avoiding the repetitive broad bands of the old canopy map.
      const c=.46+.14*Math.sin(u*7+Math.cos(v*5)*2.8)+.11*Math.sin(v*13+Math.sin(u*9)*2)
        +.12*Math.sin(u*29+v*19)+.10*Math.cos(u*51-v*39)+.06*Math.cos(u*64+v*37);
      const f=Math.max(0,Math.min(255,Math.round(150+104*c)));const i=(y*size+x)*4;
      data[i]=f;data[i+1]=Math.min(255,f+7);data[i+2]=f*.92;data[i+3]=255;
    }
    const t=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.encoding=THREE.sRGBEncoding;t.needsUpdate=true;return t;
  }
  const foliage=new THREE.MeshStandardMaterial({map:foliageMap(),roughness:.98,flatShading:false});
  // Keep all batching: the textured stone uses one material and two draws.
  for (const [g, items] of groups) {
    const m = new THREE.InstancedMesh(
      g,
      (g===block||g===cliff)?stone:g===leaf?foliage:new THREE.MeshStandardMaterial({ roughness: 1, flatShading: g!==pine&&g!==leaf&&g!==roof }),
      items.length,
    );
    items.forEach(([matrix, c], i) => {
      m.setMatrixAt(i, matrix);
      m.setColorAt(i, c);
    });
    scene.add(m);
  }
  // Scenery is optional: the procedural terrain/materials already exist.
  // Give cached images a short grace period, but never let one stalled
  // texture keep the next wave and its saved heat from becoming playable.
  // Each PBR group still installs atomically if it finishes later.
  if(!pending.length)return Promise.resolve();
  let grace;
  return Promise.race([Promise.all(pending),new Promise(resolve=>{grace=setTimeout(resolve,350);})])
    .finally(()=>clearTimeout(grace));
}
