function coast(scene) {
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
 vec3 c=mix(vec3(.77,.86,.92),vec3(.14,.39,.73),pow(clamp(d.y+.07,0.,1.),.49));
 float sunDot=max(0.,dot(d,normalize(vec3(.62,.34,-.76))));
 c+=vec3(.50,.35,.19)*pow(sunDot,25.)+vec3(.9,.8,.55)*smoothstep(.9988,.9996,sunDot);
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
 gl_FragColor=vec4(c,1.);}`,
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
      const chip=.015*Math.sin(p.x*37+p.y*43+p.z*29)+.009*Math.sin(p.x*61-p.y*47+p.z*57);
      p.addScaledVector(n,chip);a.setXYZ(i,p.x,p.y,p.z);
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

  const groups = new Map(),
    obj = new THREE.Object3D();
  function put(g, x, y, z, w, h, d, color, rotation = 0, tilt = 0) {
    obj.position.set(x, y, -z);
    obj.scale.set(w, h, d);
    obj.rotation.set(tilt, rotation, 0);
    obj.updateMatrix();
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push([obj.matrix.clone(), new THREE.Color(color).multiplyScalar(0.68 + random() * 0.43)]);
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
        const a=k*2.399,rad=h*(.13+.08*random()),yr=h*(.65+.24*random());
        put(leaf,x+Math.cos(a)*rad,y+yr,z+Math.sin(a)*rad,
          h*(.16+.05*random()),h*(.12+.045*random()),h*(.16+.06*random()),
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
  for (let row = 0; row < 7; row++) {
    for (let z = -20; z < 220;) {
      const len = 1.3 + random() * 2.9;
      put(
        block,
        16.3 + row * 0.27 + random() * 0.31,
        row * 0.82 - 0.62,
        z + len * 0.5,
        3,
        0.82,
        len - 0.046,
        (row===0?[0x685344,0x83664d,0x92704d]:[0xc18c5f,0xcda172,0xc88b56,0xd4aa7e])[Math.floor(random()*(row===0?3:4))],
        random() * 0.04,
        random() * 0.04,
      );
      // Warm irregular sandstone cap and thin weathering seams on the
      // water-facing side. Keep the existing full breakwall geometry.
      if(row>0){
        put(box,14.77+row*.27, row*.82-.36,z+len*.51,.07,.056,len*.89,0xcda071,0,0);
        put(box,14.74+row*.27,row*.82-.81,z+len*.50,.045,.045,len*.95,0x614939);
        if(random()<.42)put(box,14.74+row*.27,row*.82-.62,z+len*.34,.045,.024,len*.48,0x9a6b4f);
      }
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
      0x765744,
      random() * 4,
    );
    put(box, 17.1, 5.28, z, 0.074, 1.25, 0.074, 0xf9e2bc);
    if (random() < 0.20) tree(20 + random() * 5, 4.4, z, 4.5 + random() * 6);
    if(random()<.73)bush(19.3+random()*2,4.8,z,1.1+random()*.5);
    put(leaf,21,4.2,z,3.2,1.65,3.1,0x6b7746,random());
  }
  for (let i = 0; i < 3; i++) put(box, 17.1, 5.06 + i * 0.41, 97, 0.076, 0.061, 235, 0xfde8bb);
  for (let z=7; z<207; z+=10+random()*7) house(25+random()*3,4.4,z,6.0+random()*5);
  // A continuous coastal headland, not individual boulders in rows.
  // Cross sections share strip vertices; sandstone shelves rise out of
  // a pale pocket beach into a green cap with neighbourhood behind.
  const terrainHeight=x=>6.4+8.3*Math.exp(-(((x+49)/32)**2))+5.2*Math.exp(-(((x-26)/29)**2))+1.3*Math.sin(x*.16)+.8*Math.sin(x*.29+.9);
  const coastline=x=>183+Math.sin(x*.031)*13+Math.sin(x*.081+1.4)*4;
  function terrain(layer){
    const near=layer===0,nx=near?121:81,nz=near?13:11,lo=-210,hi=105;
    const pos=[],cols=[],uv=[],indices=[];
    for(let i=0;i<nx;i++){
      const x=lo+(hi-lo)*i/(nx-1);
      const h=near?terrainHeight(x):16+6*Math.sin(x*.033+layer)+3*Math.sin(x*.081+layer*2)+2*Math.sin(x*.16);
      const z=near?coastline(x):223+layer*39+Math.sin(x*.035+layer)*24+Math.sin(x*.08)*8;
      for(let j=0;j<nz;j++){
        const f=j/(nz-1);
        let yy,zz,c;
        if(near){
          // Beach, stepped cliff faces, overhang colour, green shoulder.
          const levels=[-.38,.03,.12,.24,.39,.405,.58,.596,.78,.80,1.0,1.06,.94];
          const depths=[-12,-8,-5,-2.8,-2.86,-1.9,-1.96,-1.20,-1.28,-.42,.3,8,24];
          const colors=[0xfce1ae,0xfce1ae,0xf1cd94,0xd69a66,0xc17e50,0xf0b97e,0xb7784f,0xe7ab73,0xb47648,0xe1a46e,0x72944e,0x4f803e,0x678c4b];
          yy=h*levels[j];if(j<3)yy=levels[j]*2;
          zz=z+depths[j]+Math.sin(x*.31+j*.65)*.53+Math.sin(x*.84+j*.21)*.31;
          c=new THREE.Color(colors[j]).multiplyScalar(.91+.12*Math.sin(x*.49+j*.7)+.07*Math.sin(x*.92+j));
        }else{
          const ridge=Math.sin(Math.PI*Math.pow(f,.72));
          yy=-1+h*ridge;zz=z+f*(55+layer*9);
          c=new THREE.Color(layer===1?0x597b6c:0x6c8e9c).multiplyScalar(.88+.17*ridge+.07*Math.sin(x*.33+f*4));
        }
        pos.push(x,yy,-zz);cols.push(c.r,c.g,c.b);uv.push(x*.145,yy*.23+zz*.035);
        if(i<nx-1&&j<nz-1){const k=i*nz+j;indices.push(k,k+1,k+nz,k+1,k+nz+1,k+nz);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
    const terrainMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide,flatShading:false,emissive:near?0x3d2d1b:0x000000,emissiveIntensity:near?.25:0,map:near?stone.map:null,bumpMap:near?stone.bumpMap:null,bumpScale:.12});
    const m=new THREE.Mesh(g,terrainMat);
    m.name=near?'Continuous sandstone headland':'Atmospheric headland '+layer;scene.add(m);
  }
  terrain(2);terrain(1);terrain(0);
  for(let x=-163;x<53;x+=3.9){
    const z=coastline(x),h=terrainHeight(x);
    if(random()<.36)put(rock,x,.45+random()*.25,z-5.4,1.4+random(),.65+random()*.44,1.1+random(),0xc39870,random()*.5);
    bush(x,h*.98,z+1.5,1.05+random()*1.15);
    if(random()<.52)tree(x+(random()-.5)*2,h*.99,z+5+random()*2,3.0+random()*5.5);
    if(random()<.42&&x>-140)house(x+random()*1.4,h*.99,z+10+random()*5,4.9+random()*2.6);
    if(random()<.66)bush(x,h*.99,z+9,1.5+random());
  }
  // A small repeatable leaf albedo, modulated by the varied instance
  // tints, breaks up each stylized canopy with light and shadow foliage.
  function foliageMap(){
    const size=128,data=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/size*Math.PI*2,v=y/size*Math.PI*2;
      const c=.50+.18*Math.sin(u*7+Math.cos(v*5)*2.8)+.12*Math.sin(v*13+Math.sin(u*9)*2)+.11*Math.sin(u*27+v*19)+.07*Math.cos(u*51-v*39);
      const f=Math.max(0,Math.min(255,Math.round(172+80*c)));const i=(y*size+x)*4;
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
}
