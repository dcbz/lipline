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
 void main(){
 vec3 d=normalize(dir);
 vec3 c=mix(vec3(.98,.86,.75),vec3(.196,.501,.798),smoothstep(-.08,.25,d.y));
 float s=max(0.,dot(d,normalize(vec3(.62,.34,-.76))));
 c+=vec3(.51,.37,.22)*pow(s,22.);
 vec2 p=d.xz/max(.04,d.y)*vec2(1.6,2.6);
 float n=value(p)*.63+value(p*3.3)*.24+value(p*9.2)*.1+value(p*24.)*.06;
 vec3 cloud=mix(vec3(.82,.793,.79),vec3(1.,.942,.845),smoothstep(.62,.67,n));
 c=mix(c,cloud,smoothstep(.57,.607,n)*smoothstep(.045,.18,d.y));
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
    pine = new THREE.ConeGeometry(1, 1, 9);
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
  function tree(x, y, z, h) {
    put(box, x, y + 0.5 * h, z, 0.09, h, 0.09, 0x54332b);
    for (let i = 0; i < 10; i++) {
      const w = h * (0.192 - i * 0.015);
      put(
        pine,
        x,
        y + h * (0.21 + 0.079 * i),
        z,
        w,
        h * 0.176,
        w,
        i % 2 ? 0x263932 : 0x354939,
        i * 0.7,
        random() * 0.13,
      );
      for (let j = 0; j < 5; j++) {
        const a = j * 1.2566 + i * 1.73;
        put(
          rock,
          x + Math.cos(a) * w * 0.71,
          y + h * (0.181 + 0.079 * i),
          z + Math.sin(a) * w * 0.71,
          w * 0.52,
          h * 0.031,
          w * 0.42,
          0x354934,
          a,
          0.18,
        );
      }
    }
  }
  function house(x, y, z, w) {
    put(box, x, y + 1.9, z, w, 4, w * 0.82, 0xf7dbab);
    put(box, x, y + 4, z, w + 0.53, 0.44, w * 0.82 + 0.5, 0xa45b3d);
    for (let i = 0; i < 4; i++)
      for (let k = 0; k < 2; k++) {
        put(box, x + (w * (i - 1.5)) / 4.7, y + 1 + k * 1.74, z - w * 0.41, 0.74, 1, 0.18, 0x29354a);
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
    if (random() < 0.25) tree(19 + random() * 4, 4, z, 4 + random() * 7);
    put(rock, 20, 4.4, z, 2.3, 1.35, 2.65, 0x838343, random());
  }
  for (let i = 0; i < 3; i++) put(box, 17.1, 5.06 + i * 0.41, 97, 0.076, 0.061, 235, 0xfde8bb);
  for (let z = 8; z < 207; z += 13) house(25, 4, z, 7 + random() * 5);
  for (let x = -120; x < 44; x += 4) {
    const z = 183 + Math.sin(x * 0.059) * 9,
      h = 9 + 4 * Math.sin(x * 0.08);
    // Layered headland with broad bedding shelves and smaller weathered blocks.
    for(let row=0;row<4;row++){
      const y=h*(.09+.18*row),w=6.3+random()*2.0;
      put(cliff,x+random()*.8,y,z-row*.35,w,h*.19+1.25,7.8,[0xb98763,0xcd9b6e,0xa67555,0xd2a27b][row],random()*.28);
    }
    put(rock, x, h * 0.96, z, 7, 2.4, 7, 0x72763d, random());
    if (random() < 0.53) tree(x, h + 1, z, 5 + random() * 8);
    else house(x, h, z, 5 + random() * 6);
    put(rock, x, -0.15, z - 9, 7, 1.33, 9, 0xfdd695, 0);
  }
  // Distant, layered headlands behind the near sandstone and beach.
  for(let layer=0;layer<2;layer++){
    for(let x=-180;x<95;x+=8){
      const z=226+layer*52+Math.sin(x*.024+layer)*15;
      const h=14+11*Math.sin(x*.034+layer*.8)+6*Math.sin(x*.082+layer);
      put(rock,x,h*.4,z,15,h,19,layer?0x557b91:0x557c75,random()*.6);
    }
  }
  // Keep all batching: the textured stone uses one material and two draws.
  for (const [g, items] of groups) {
    const m = new THREE.InstancedMesh(
      g,
      (g===block||g===cliff)?stone:new THREE.MeshStandardMaterial({ roughness: 1, flatShading: g!==pine }),
      items.length,
    );
    items.forEach(([matrix, c], i) => {
      m.setMatrixAt(i, matrix);
      m.setColorAt(i, c);
    });
    scene.add(m);
  }
}
