// World-space chase camera. All visible geometry is generated from the scene and simulation.
const BreakView = (() => {
  function makeSpray(scene, mobile) {
    const count = mobile ? 1550 : 3600;
    const g = new THREE.BufferGeometry();
    const a = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const info = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
    g.setAttribute('position', a);
    g.setAttribute('drop', info);
    const v = new Float32Array(count * 3);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { pixels: { value: 800 } },
      vertexShader: `attribute vec2 drop;varying float opacity; uniform float pixels;void main(){
 vec4 p=modelViewMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*p;
 gl_PointSize=clamp(drop.y*pixels/max(.1,-p.z),1.,45.);
 opacity=min(1.,drop.x*5.);
 }`,
      fragmentShader: `varying float opacity;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(.92,.982,1.,opacity*(1.-smoothstep(.23,.5,d)));}`,
    });
    const points = new THREE.Points(g, mat);
    points.frustumCulled = false;
    scene.add(points);
    let cursor = 0,
      prev;
    function dot(x, y, z, vx, vy, vz, r) {
      const i = cursor++ % count;
      a.setXYZ(i, x, y, z);
      v.set([vx, vy, vz], i * 3);
      info.setXY(i, 0.23 + Math.random() * 0.55, r);
    }
    return (r, dt, edges, px) => {
      if (prev !== r) {
        info.array.fill(0);
        prev = r;
      }
      mat.uniforms.pixels.value = px;
      for (let i = 0; i < count; i++) {
        if (info.getX(i) <= 0) continue;
        info.setX(i, info.getX(i) - dt);
        v[3 * i + 1] -= dt * 9.81;
        for (let j = 0; j < 3; j++) a.array[3 * i + j] += dt * v[3 * i + j];
      }
      const random = Math.random,
        rate = (mobile ? 820 : 1830) * dt;
      if (!r.air && !r.crash && r.duck < 0.5)
        for (let i = 0; i < rate; i++) {
          const s = i % 2 ? 1 : -1;
          const f = random(),
            width = 0.296 + random() * 0.057;
          const power = 1 + r.land * 2.1 + Math.abs(r.lean) * 0.56;
          const y = r.sea.height(r.x + s * width, r.z - f * 0.38);
          dot(
            r.x + s * width,
            y + 0.08,
            -r.z + f * 0.38,
            r.vx * 0.8 + s * (0.32 + random() * 1.6) * power,
            (1.7 + random() * 2.6) * power,
            -r.speed * 0.53,
            0.002 + random() ** 3 * 0.016,
          );
        }
      for (let i = 0; i < rate * 0.88 && edges.length; i++) {
        const [x, y, z] = edges[Math.floor(random() * edges.length)];
        dot(x, y, z, 0.5 + random() * 2, random() * 2.4 - 2.4, -random() * 4, 0.006 + random() ** 3 * 0.059);
      }
      for (let i = 0; i < rate * 0.75; i++) {
        const z = r.z + random() * 36;
        const h = r.sea.height(14.8, z);
        if (h < 0.36) continue;
        dot(14.65, h, -z, -2 - random() * 3, random() * 6, random() * 2 - 1, 0.04 + random() * 0.17);
      }
      info.needsUpdate = a.needsUpdate = true;
    };
  }
  async function create(canvas) {
    const mobile = matchMedia('(pointer:coarse)').matches;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !mobile,
      powerPreference: 'high-performance',
    });
    THREE.ColorManagement.enabled = true;
    renderer.outputEncoding = THREE.sRGBEncoding;
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(60, 1, 0.035, 600);
    scene.fog = new THREE.FogExp2(0xb4d4e6, 0.0048);
    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x6cadc8, 0.52));
    const sun = new THREE.DirectionalLight(0xffd9ac, 1.17);
    sun.position.set(6, 5, -6);
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0xd9ebff, 0.28);
    rim.position.set(-4, 5, 3);
    scene.add(rim);
    coast(scene);
    const surface = buildWater(scene, mobile);
    const pose = buildSurfer(scene);
    const spray = makeSpray(scene, mobile);
    function resize() {
      renderer.setPixelRatio(
        Math.min(devicePixelRatio, Math.sqrt((mobile ? 1300000 : 2550000) / (innerWidth * innerHeight))),
      );
      renderer.setSize(innerWidth, innerHeight, false);
      camera.aspect = innerWidth / innerHeight;
      camera.fov = camera.aspect < 1 ? 78 : 58;
      camera.updateProjectionMatrix();
    }
    addEventListener('resize', resize);
    resize();
    let prev,
      t = 0,
      pitch = 0,
      bank = 0,
      yaw = 0,
      cy = 0;
    return (r, dt, menu) => {
      t += dt;
      const a = r.sea.sample(r.x, r.z);
      const snap = prev !== r;
      prev = r;
      const ease = snap ? 1 : 1 - Math.exp(-11 * dt);
      const turn = Math.atan2(r.vx, Math.max(4, r.speed));
      const slash = Math.sin(r.bank * Math.PI * 2) * (r.vx < 0 ? -1 : 1);
      const slope = a.sz * Math.cos(turn) + a.sx * Math.sin(turn);
      pitch += ((r.air ? Math.atan2(r.vy, r.speed) : Math.atan(slope) * 0.69) - pitch) * ease;
      bank += ((r.air ? 0 : -Math.atan(a.sx) * 0.55 + r.lean * 0.44 + slash * 0.42) - bank) * ease;
      yaw += (turn + slash * 0.55 - yaw) * ease;
      pose(r, pitch, bank, yaw);
      const edges = surface(r, t);
      spray(r, dt, edges, canvas.height);
      const back = 1.69 + Math.min(1.62, r.height * 0.85) + (camera.aspect < 1 ? 0.81 : 0);
      const x = r.x + 0.29 - yaw * 0.66;
      const z = r.z - back;
      const targetY = r.y + 1.04 + Math.min(0.78, r.height * 0.36);
      cy = snap ? targetY : cy + (targetY - cy) * (1 - Math.exp(-dt * 9));
      for (let i = 0; i < 8; i++) {
        const f = i / 8;
        cy = Math.max(
          cy,
          (r.sea.height(x + (r.x - x) * f, z + f * back) + 0.14 - (r.y + 0.21) * f) / (1 - f),
        );
      }
      camera.position.set(x, cy, -z);
      camera.lookAt(r.x + 0.035 + yaw * 0.22 - (menu ? 0.71 : 0), r.y + 0.571, -r.z);
      camera.rotateZ(-bank * 0.075);
      if (r.wide) {
        camera.position.set(r.x + 8, 16, -r.z + 6);
        camera.lookAt(r.x + 4, 1, -r.z - 5);
      }
      renderer.render(scene, camera);
    };
  }
  return { create };
})();
