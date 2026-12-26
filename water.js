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
 attribute vec2 surf;
 varying vec2 vSurf;
 varying vec3 p,n;
 void main(){
 p=position; n=normal; vSurf=surf;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `
 uniform float time,travel,wake;
 uniform vec3 rider;
 varying vec3 p,n;
 varying vec2 vSurf;
 float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 float brush(vec2 p){
 vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
 }
 void main(){
 // Screen-door cutaway only where the overhang obscures the chase subject.
 if(vSurf.y>.001){
   vec3 axis=cameraPosition-rider;
   float f=dot(p-rider,axis)/dot(axis,axis);
   float dist=length(p-rider-axis*f);
   if(f>0. && f<1.06 && dist<.55+.32*hash(gl_FragCoord.xy))discard;
 }
 vec3 eye=normalize(cameraPosition-p);
 vec3 norm=normalize(n);
 if(dot(norm,eye)<0.)norm=-norm;
 vec2 uv=vec2(p.x*.72-p.z*.68,p.x*.68+p.z*.72);
 uv.x-=p.y*.9+time*1.62;
 uv.y+=p.y*.32+time*.52;
 float a=brush(uv*vec2(1.5,3.5));
 float streak=brush(uv*vec2(3.,13.)+a*1.7);
 float fleck=brush(uv*vec2(7.,58.)+2.*streak);
 float ink=floor((streak*.59+fleck*.23+a*.18)*6.)/6.-.43;
 float farFade=smoothstep(10.,58.,length(cameraPosition-p));
 ink*=1.-farFade*.85;
 vec3 light=normalize(vec3(.62,.34,-.76));
 vec3 N=normalize(norm+vec3(ink*.35,(fleck-.5)*.08,(a-.5)*.19));
 float fres=pow(1.-abs(dot(N,eye)),3.);
 float glint=max(0.,dot(reflect(-eye,N),light));
 float thin=smoothstep(.8,4.3,p.y);
 vec3 deep=vec3(.026,.185,.26);
 vec3 blue=vec3(.032,.326,.417);
 vec3 turquoise=vec3(.035,.715,.687);
 float face=clamp(.3+.3*N.y+.21*N.x+ink*.67,0.,1.);
 vec3 color=mix(deep,blue,face);
 color=mix(color,turquoise,clamp(thin*(.4+N.x*.32)+vSurf.y*.27,0.,1.));
 color+=vec3(.035,.16,.18)*ink;
 color=mix(color,vec3(.52,.76,.92),fres*.55);
 color+=.09*smoothstep(.56,.62,streak)*vec3(.4,.8,1.);
 float band=brush(vec2(uv.x*1.5,uv.y*9.+a));
 color*=.83+.29*smoothstep(.29,.36,band)*(1.-farFade*.88);
 color+=pow(glint,18.)*vec3(.37,.28,.18);
 color=mix(color,vec3(1.,.916,.73),smoothstep(.981,1.015,glint+.08*ink));
 color=mix(color,vec3(.11,.37,.48),farFade*.53);
 vec3 rel=p-rider;
 float back=rel.z;
 float rail=abs(abs(rel.x+back*travel)-.31-max(back,0.)*.34);
 float wakeFoam=wake*smoothstep(-.43,.14,back)*(1.-smoothstep(1.,4.,back))*exp(-rail*4.2);
 float turbulence=brush(vec2(p.x-p.y*.3-time,p.z)*12.+fleck);
 float froth=vSurf.x+wakeFoam+.93*clamp((p.x-13.35)*.85,0.,1.);
 float foam=smoothstep(.83,1.15,froth*.74+.51*turbulence+.32*fleck);
 foam=max(foam,wakeFoam*(.32+fleck*.7));
 color=mix(color,vec3(.835,.946,1.)+vec3(.16,.048,0.)*a,foam);
 color*=1.-.34*wake*exp(-rel.x*rel.x*6.-rel.z*rel.z*1.67);
 float d=length(cameraPosition-p);
 gl_FragColor=vec4(mix(color,vec3(.69,.823,.895),1.-exp(-.000065*d*d)),1.);
 }`,
  });
  function grid(nx, nz) {
    const g = new THREE.BufferGeometry(),
      idx = [];
    const pos = new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3),
      s = new THREE.BufferAttribute(new Float32Array(nx * nz * 2), 2);
    for (let i = 0; i < nz - 1; i++)
      for (let j = 0; j < nx - 1; j++) {
        const k = i * nx + j;
        idx.push(k, k + 1, k + nx, k + nx, k + 1, k + nx + 1);
      }
    g.setAttribute('position', pos);
    g.setAttribute('surf', s);
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, shader);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return {
      pos,
      s,
      nx,
      nz,
      refresh() {
        pos.needsUpdate = s.needsUpdate = true;
        g.computeVertexNormals();
      },
    };
  }
  const face = grid(mobile ? 116 : 169, mobile ? 136 : 205),
    barrel = grid(mobile ? 21 : 32, mobile ? 92 : 140);
  const spray = [];
  return (r, time) => {
    const sea = r.sea;
    shader.uniforms.time.value = time;
    shader.uniforms.rider.value.set(r.x, r.y, -r.z);
    shader.uniforms.travel.value = r.vx / Math.max(4, r.speed);
    shader.uniforms.wake.value = r.air || r.crash ? 0 : 1;
    const { pos, s, nx, nz } = face;
    const start = Math.floor(r.z * 4) / 4 - (r.wide ? 22 : 6);
    for (let j = 0; j < nz; j++) {
      const v = j / (nz - 1),
        z = start + v * (r.wide ? 60 : 27) + v ** 5 * 166;
      for (let i = 0; i < nx; i++) {
        const u = 1 - i / (nx - 1),
          x = 15 - u * 27 - u ** 6 * 128;
        const k = j * nx + i;
        const y = sea.height(x, z);
        const chop =
          0.029 * Math.sin(x * 3.5 + z * 1.3 - time * 4.1) + 0.021 * Math.sin(z * 4.4 - time * 5 + x);
        pos.setXYZ(k, x, y + chop, -z);
        s.setXY(k, sea.at(sea.foam, x, z) * 0.86, 0);
      }
    }
    face.refresh();
    spray.length = 0;
    for (let j = 0; j < barrel.nz; j++) {
      const z = start + j * (r.wide ? 0.55 : 0.25);
      const l = sea.lip(z);
      const reach = l.reach;
      for (let i = 0; i < barrel.nx; i++) {
        const u = i / (barrel.nx - 1),
          k = j * barrel.nx + i;
        const a = u * 2.52 - 0.41;
        const chop = Math.sin(z * 5 + time * 3) * 0.058 + Math.sin(z * 13 - time * 11) * 0.036;
        const x = l.x + reach * (0.37 + 0.74 * Math.sin(a)) + 0.75 * chop * u;
        const y = l.h + l.b * (-0.46 + 1.54 * Math.sin(u * 2.95)) - l.fall * 0.45 * u ** 6 + chop * u;
        const forward = z + reach * 0.255 * u * u;
        const yy = l.b < 0.18 ? sea.height(x, z) - 0.16 : y;
        barrel.pos.setXYZ(k, x, yy, -forward);
        barrel.s.setXY(k, 0.15 + Math.max(0, u - 0.69) * 3.1 + chop * 1.2, u);
        if (i === barrel.nx - 1 && l.b > 0.42) spray.push([x, y, -forward]);
      }
    }
    barrel.refresh();
    return spray;
  };
}
