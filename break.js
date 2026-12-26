// Painted textures, perspective-projected crest grid and a jointed rider in keyframe pixels.
const BreakView = (() => {
  const { clamp, swell } = Line;
  const W = 1672,
    H = 941,
    TAU = 2 * Math.PI;
  const img = (src) =>
    new Promise((resolve, reject) => {
      const a = new Image();
      a.onload = () => resolve(a);
      a.onerror = () => reject(new Error(src));
      a.src = src;
    });
  function texture(source) {
    const map = new THREE.Texture(source);
    map.needsUpdate = true;
    return map;
  }
  function riderArt(frame) {
    // Trace the original silhouette in keyframe coordinates. Keep the gaps between legs open.
    const canvas = document.createElement('canvas');
    canvas.width = 740;
    canvas.height = 656;
    const c = canvas.getContext('2d');
    c.translate(-270, -390);
    const contour = new Path2D(`M805 468 L807 456 L800 460 L806 450 L796 449 L805 441
      Q792 443 793 433 Q799 442 805 420 L813 418 Q809 413 818 406 L816 414
      Q835 394 852 405 Q847 396 840 401 Q849 389 856 403 L872 405 L868 398
      Q883 401 881 416 L887 409 L885 418 Q901 428 897 420 Q903 430 892 430
      L901 442 L895 440 L898 455 L888 448 L892 461 L887 458 L884 478
      L895 482 Q942 482 947 528 L965 553 Q973 549 980 556 Q993 555 994 576
      Q993 590 981 596 Q977 646 929 707 Q920 717 852 708 L847 710 Q836 729 822 736
      Q818 756 770 791 L758 828 L763 941 L579 941 Q595 910 670 809
      Q696 745 723 741 L729 695 L701 698 Q683 719 649 722 Q638 736 576 760
      L540 806 Q523 873 494 941 L276 941 Q308 876 471 765 L511 730 Q522 718 542 714
      L565 679 Q575 663 596 656 Q605 631 649 583 L653 564 Q626 512 675 499
      Q696 486 715 485 Q732 462 775 470 Q791 465 805 468 Z
      M707 695 L749 665 L748 679 L731 698 Z`);
    c.save();
    c.clip(contour, 'evenodd');
    c.drawImage(frame, 0, 0);
    c.restore();
    // Complete the two cropped blade tips when the camera pulls back during a launch.
    // Feather the hand-drawn extension into the printed texture along each blade.
    function fadeOut(x, y, width) {
      const fade = c.createLinearGradient(0, y, 0, y + 43);
      fade.addColorStop(0, 'transparent');
      fade.addColorStop(1, '#000');
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = fade;
      c.fillRect(x, y, width, 90);
      c.restore();
    }
    fadeOut(270, 870, 270);
    fadeOut(546, 893, 260);
    c.strokeStyle = '#111f29';
    c.lineWidth = 3;
    for (const [d, ribs] of [
      [
        'M344 862 Q270 924 274 981 Q336 993 434 1017 Q470 1005 520 862',
        'M391 865 L284 981 M476 865 L403 1008 M486 865 L420 1011',
      ],
      [
        'M618 881 Q558 955 557 1018 Q647 1002 749 1034 Q768 1008 756 881',
        'M651 885 L587 1014 M720 885 L708 1025 M727 885 L716 1028',
      ],
    ]) {
      const p = new Path2D(d);
      const g = c.createLinearGradient(0, 912, 0, 1034);
      g.addColorStop(0, '#35a9b4');
      g.addColorStop(0.33, '#36a8b3');
      g.addColorStop(1, '#166279');
      c.fillStyle = g;
      c.save();
      c.globalCompositeOperation = 'destination-over';
      c.stroke(p);
      c.clip(p);
      c.lineWidth = 2;
      c.stroke(new Path2D(ribs));
      c.strokeStyle = '#abebe4';
      c.translate(3, 0);
      c.stroke(new Path2D(ribs));
      for (let i = 0; i < 240; i++) {
        const x = 240 + Math.random() * 550,
          y = 912 + Math.random() * 120;
        c.fillStyle = i % 2 ? '#fff7' : '#042f4655';
        c.beginPath();
        c.ellipse(x, y, 1, Math.random() * 5, 0.53, 0, TAU);
        c.fill();
      }
      c.translate(-3, 0);
      c.fillStyle = g;
      c.fill(p);
      c.restore();
    }
    return texture(canvas);
  }
  const common = `
    uniform vec2 view;
    uniform float time,turn,travel,tube,closeout,impact,submerge;
    uniform vec3 board;
    vec4 projectScene(vec2 p) {
      vec2 a=(p-vec2(836.,470.5))*vec2(2.,-2.)/view;
      return vec4(a,0.,1.);
    }
  `;
  const seaVertex =
    common +
    `
    attribute vec3 swellData;
    varying vec2 coord;
    varying vec3 wave;
    void main(){
      vec2 p=position.xy;
      coord=p/vec2(1672.,941.);
      wave=swellData;
      float barrel=(1.-smoothstep(.39,1.08,coord.x))*(1.-smoothstep(.32,.91,coord.y));
      float coast=smoothstep(.47,.86,coord.x)*(1.-smoothstep(.31,.55,coord.y));
      float pump=sin(time*1.85+coord.y*5.)*.45+sin(time*1.14+coord.x*3.)*.55;
      p.x+=barrel*(34.*pump+235.*tube+370.*closeout)*smoothstep(-.13,.26,coord.x);
      p.y+=barrel*(32.*sin(time*2.+coord.x*8.)+130.*closeout+68.*tube)*smoothstep(-.09,.26,coord.y);
      p+=coast*(p-vec2(980.,236.))*min(travel,155.)*.0016;
      p.y+=6.*sin(time*2.7+coord.x*8.)+4.*sin(time*5.7+coord.y*9.);
      p.y-=swellData.x;
      p.x-=turn*(50.+coord.y*70.);
      p.y+=turn*(coord.x-.5)*55.;
      gl_Position=projectScene(p);
    }`;
  const seaFragment =
    common +
    `
    uniform sampler2D paint,grain,foamAtlas;
    varying vec2 coord;
    varying vec3 wave;
    vec3 ink(vec2 p){
      vec2 margin=vec2(.033,.018);
      vec2 uv=margin+p*(1.-2.*margin);
      return texture2D(paint,vec2(uv.x,1.-uv.y)).rgb;
    }
    float noise(vec2 p){return texture2D(grain,p).r;}
    void main(){
      vec2 p=coord;
      float barrel=(1.-smoothstep(.409,.49,p.x))*(1.-smoothstep(.25,.58,p.y));
      float sea=smoothstep(.26,.44,p.y+.08*(1.-p.x));
      float depth=max(0.,p.y-.34);
      vec2 q=p-vec2(.36,.36);
      vec2 flow=mix(vec2((p.x-.49)*.49,p.y-.29)*sea*(.055+depth*.34),
                    vec2(-q.y*.54,q.x)*.25,barrel);
      vec2 n=texture2D(grain,p*vec2(2.,4.)-time*.1).rg-.5;
      vec2 jitter=n*(.001+.002*depth)*(barrel+sea);
      float phase=travel*.138+p.x*.4+p.y*.2;
      float a=fract(phase), b=fract(phase+.5);
      vec2 uv=p+jitter;
      vec3 col=mix(ink(uv-flow*(a-.5)),ink(uv-flow*(b-.5)),abs(2.*a-1.));
      // Travelling, broken ink lines and reflected flecks on the face.
      vec2 f=vec2((p.x-.46)/(.29+depth),1./(.24+depth)+travel*.185);
      float lines=noise(f*vec2(1.2,.14));
      col*=1.+(lines-.5)*.17*smoothstep(.0,.22,depth);
      col+=vec3(.93,.75,.51)*smoothstep(.73,.96,lines)*smoothstep(.38,.81,col.r)*smoothstep(.0,.12,depth);
      float ridge=wave.y;
      if(wave.z>.001){
        float white=noise(p*vec2(1.8,4.)+time*.24);
        col=mix(col,vec3(.025,.50,.54),min(.54,ridge*.25));
        col*=1.+wave.z*.24;
        float crest=smoothstep(.42,.96,ridge+.35*(white-.5));
        col=mix(col,vec3(1.,.95,.85),crest*(.66+.34*white));
      }
      // Rail wakes fan out behind the board. Advect foam independently of the face.
      vec2 local=(p*vec2(1672.,941.)-board.xy)/board.z;
      float z=local.y;
      float w=max(0.,z);
      float lateral=local.x+w*(.42+turn*.34);
      float dist=abs(lateral)-(163.+w*.46);
      float foam=noise(vec2(dist*.002,(z-travel*130.)*.001));
      float spray=exp(-abs(dist)/(19.+.17*w))*(.46+foam);
      spray+=.32*exp(-abs(dist)/(64.+w*.34))*lines;
      spray+=.35*exp(-abs(lateral)/(230.+w*.56))*foam;
      spray*=smoothstep(-50.,70.,z)*impact;
      // Sample the breaking whitewater from the left edge of the keyframe.
      vec2 edge=p+vec2(.014*sin(p.y*12.+time*3.),.028*sin(time*4.+p.x*17.))+n*.004;
      float wash=(1.-smoothstep(.105,.236,edge.x))*smoothstep(.31,.5,edge.y);
      float sampleY=min(.89,edge.y*.79+.1);
      vec3 foamInk=texture2D(foamAtlas,vec2(abs(edge.x),1.-sampleY)).rgb;
      col=mix(col,foamInk,wash*(1.-smoothstep(.83,.89,sampleY)));
      col*=1.-impact*.45*exp(-dot(local/vec2(189.,90.),local/vec2(189.,90.)));
      col=mix(col,vec3(.87,.92,.97),clamp(spray,0.,.96));
      col*=1.-.17*tube;
      col=mix(col,vec3(.015,.24,.29),submerge*.76);
      gl_FragColor=vec4(col,1.);
    }`;
  const riderVertex =
    common +
    `
    uniform float bank,kick,spin;
    varying vec2 vUv;
    void main(){
      vUv=uv;
      vec2 p=position.xy;
      float legs=smoothstep(14.,310.,p.y);
      float side=smoothstep(-165.,-82.,p.x+p.y*.44)*2.-1.;
      p.x-=legs*turn*105.;
      p.y+=legs*side*kick*13.;
      p.x+=kick*4.*smoothstep(100.,220.,-p.y);
      p.y+=bank*p.x*.19;
      p.x+=bank*max(-p.y,0.)*.22;
      p=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*p;
      gl_Position=projectScene(board.xy+p*board.z);
    }`;
  const riderFragment =
    common +
    `
    uniform sampler2D rider;
    varying vec2 vUv;
    void main(){
      vec4 c=texture2D(rider,vUv);
      c.rgb*=1.-tube*.23;
      c.rgb=mix(c.rgb,vec3(.02,.32,.40),.72*submerge);
      gl_FragColor=c;
    }`;
  const sprayVertex =
    common +
    `
    attribute vec3 tint;
    varying vec3 drops;
    uniform float ratio;
    void main(){
      drops=tint;
      gl_Position=projectScene(position.xy);
      gl_PointSize=position.z*ratio;
    }`;
  const sprayFragment = `
    varying vec3 drops;
    void main(){
      vec2 p=gl_PointCoord-.5;
      p.x+=p.y*drops.z;
      p.x*=drops.y;
      gl_FragColor=vec4(.96,.97,1.,drops.x*(1.-smoothstep(.12,.5,length(p))));
    }`;
  // Geometry is authored in keyframe pixels. On the water, a perspective ray
  // maps each grid point to its world-space intersection with the wave field.
  function grid(width, height, nx, ny, x0, y0) {
    const g = new THREE.PlaneGeometry(width, height, nx, ny);
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) a.setXYZ(i, x0 + a.getX(i) + width / 2, y0 + height / 2 - a.getY(i), 0);
    return g;
  }
  async function create(canvas) {
    const [coast, frame] = await Promise.all([img('point.webp'), img('keyframe.webp')]);
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false });
    const scene = new THREE.Scene(),
      cam = new THREE.Camera();
    const view = new THREE.Vector2(),
      board = new THREE.Vector3();
    const noise = new THREE.DataTexture(
      Uint8Array.from({ length: 256 * 256 * 4 }, () => Math.random() * 256),
      256,
      256,
    );
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
    noise.generateMipmaps = true;
    noise.magFilter = THREE.LinearFilter;
    noise.minFilter = THREE.LinearMipMapLinearFilter;
    noise.needsUpdate = true;
    const uniforms = {};
    for (const key of 'time turn travel tube closeout bank kick spin ratio impact submerge'.split(' '))
      uniforms[key] = { value: 0 };
    const paint = texture(coast);
    paint.wrapS = paint.wrapT = THREE.MirroredRepeatWrapping;
    Object.assign(uniforms, {
      view: { value: view },
      board: { value: board },
      paint: { value: paint },
      rider: { value: riderArt(frame) },
      grain: { value: noise },
      foamAtlas: { value: texture(frame) },
    });
    const mobile = matchMedia('(pointer:coarse)').matches;
    function resize() {
      const aspect = innerWidth / innerHeight;
      view.set(Math.min(W, H * aspect), Math.max(793, Math.min(H, W / aspect)));
      renderer.setPixelRatio(
        Math.min(devicePixelRatio, Math.sqrt((mobile ? 1350000 : 2750000) / (innerWidth * innerHeight))),
      );
      renderer.setSize(innerWidth, innerHeight, false);
      uniforms.ratio.value = canvas.width / view.x;
    }
    addEventListener('resize', resize);
    resize();
    function layer(g, vertexShader, fragmentShader, order, particles = false) {
      const mat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      });
      mat.forceSinglePass = true;
      const mesh = particles ? new THREE.Points(g, mat) : new THREE.Mesh(g, mat);
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    function attr(g, key, n) {
      const a = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(key, a);
      return a;
    }
    const surface = grid(W + 420, H + 400, mobile ? 114 : 176, mobile ? 108 : 158, -210, -150);
    const pos = surface.attributes.position;
    const heights = attr(surface, 'swellData', pos.count);
    layer(surface, seaVertex, seaFragment, 0);
    layer(grid(740, 656, 50, 52, -530, -228), riderVertex, riderFragment, 2);
    function particles(count, order) {
      const g = new THREE.BufferGeometry();
      const xy = attr(g, 'position', count),
        color = attr(g, 'tint', count);
      layer(g, sprayVertex, sprayFragment, order, true);
      let k = 0;
      return {
        dot(x, y, size, alpha, width = 1, tilt = 0) {
          if (k >= count || alpha <= 0 || y < 0 || y > H + 90 || x < -30 || x > W + 30) return;
          xy.setXYZ(k, x, y, size);
          color.setXYZ(k++, alpha, width, tilt);
        },
        flush() {
          g.setDrawRange(0, k);
          k = 0;
          xy.needsUpdate = color.needsUpdate = true;
        },
      };
    }
    const mist = particles(4800, 1),
      splash = particles(1600, 3);
    const rand = Float32Array.from({ length: 26000 }, () => Math.random());
    let t = 0,
      distance = 0,
      turn = 0,
      barrel = 0;
    function render(r, dt, menu = false) {
      t += dt;
      distance = menu ? 0 : r.z;
      const fit = Math.min(1, view.x / 935);
      const edge = clamp((r.close || 0) + r.crash * 1.75);
      const air = clamp(r.air / (r.flight || 1));
      const kick = Math.sin(t * (r.speed > 10 ? 10 : 5));
      const slash = Math.sin((r.bank / 0.55) * Math.PI) * (r.vx < 0 ? -1 : 1);
      turn += (r.lean * 0.63 + r.x * 0.115 - turn) * clamp(6 * dt);
      barrel += (clamp((-r.x - 1) * 0.53) * r.spot.hollow - barrel) * clamp(dt * 4);
      const scale = fit * (1 - 0.32 * Math.sin(air * Math.PI) - 0.12 * r.duck);
      const bx = 836 + fit * (r.x * 49 + turn * 66 + slash * 44 - 36 + (menu ? 90 : 0));
      const by =
        628 +
        kick * 3 +
        Math.sin(t * 3.1) * 6 +
        38 * r.duck -
        91 * r.height -
        34 * (r.surface || 0) +
        28 * r.x -
        30 * Math.abs(slash) +
        r.crash * 340;
      board.set(bx, by, scale);
      const spin = r.roll ? TAU * r.spin * clamp((r.air - r.roll) / (r.flight - r.roll)) : 0;
      const contact = clamp(1 - r.height * 2 - r.duck * 0.7 - r.crash * 4);
      const values = {
        time: t,
        turn,
        travel: distance,
        tube: barrel,
        closeout: edge,
        bank: turn + slash,
        kick,
        spin: spin + slash * 0.43 + turn * 0.09 + r.crash * 4,
        impact: contact,
        submerge: r.duck + clamp(r.crash * 2),
      };
      for (const name in values) uniforms[name].value = values[name];
      const centre = 836 - 100 * turn;
      const waves = r.sections.filter((s) => s.strength > 0);
      if (waves.length || heights.active) {
        heights.array.fill(0);
        for (let i = 0; i < pos.count && waves.length; i++) {
          const row = pos.getY(i) - 252;
          if (row < 35) continue;
          const depth = 400 / row;
          const x = ((pos.getX(i) - 836) * depth) / 130 + r.x * 0.6;
          const z = r.z + 8 * (depth - 1);
          let h = 0;
          for (const s of waves) {
            if (Math.abs(z - s.z) > 16 || Math.abs(x - s.x) > 16) continue;
            h += swell(s, x, z);
          }
          if (h < 0.01) continue;
          let foam = 0;
          for (const s of waves) {
            const dx = x - s.x,
              d = z - s.z - (s.reflected ? 0.67 : -0.67) * dx;
            foam += s.strength * Math.exp((-dx * dx) / 45 - (d * d) / 0.32);
          }
          const fade = clamp((1200 - pos.getY(i)) / 270);
          heights.setXYZ(
            i,
            ((h * 84 + foam * Math.sin(x * 9 + t * 10) * 5) * fade) / depth,
            foam * fade,
            Math.min(1, h * 0.5),
          );
        }
        heights.needsUpdate = true;
        heights.active = waves.length > 0;
      }
      // Spray from the impact point on the wall, and the moving intersection.
      for (const s of waves) {
        const depth = 1 + (s.z - r.z) / 8;
        if (depth < 0.6) continue;
        for (let i = 0; i < 3600; i += 4) {
          const life = (rand[i] + t * 1.85) % 1,
            dx = (rand[i + 1] - 0.5) * 11;
          const wx = s.x + dx,
            wz = s.z + (s.reflected ? 0.67 : -0.67) * dx;
          const d = 1 + (wz - r.z) / 8;
          if (d < 0.66) continue;
          const x = centre + (130 * (wx - r.x * 0.6)) / d;
          const y = 252 + (400 - 84 * swell(s, wx, wz)) / d;
          mist.dot(
            x + (life * rand[i + 2] * 65) / d,
            y + (life * life * 140 - life * 275 * rand[i + 2]) / d,
            (2 + rand[i + 3] * 10) / d,
            (1 - life) * s.strength * 0.94,
          );
        }
      }
      // Spindrift at the pitching lip, and windblown impact spray at the wall.
      const wallHit = Math.max(0, ...waves.map((s) => s.impact));
      for (let i = 0; i < 4800; i += 4) {
        const life = (rand[i] + t * (0.85 + rand[i + 3])) % 1;
        const x = rand[i + 1],
          y = rand[i + 2];
        if (i < 3400) {
          mist.dot(
            716 - turn * 75 + barrel * 250 + edge * 410 + (x - 0.5) * 97 + life * (175 * x - 50),
            295 - y * 286 + life * life * 200 - life * 390 * rand[i + 3] + edge * 110 + barrel * 68,
            1.4 + 5 * rand[i + 3],
            (1 - life) * 0.87,
          );
        } else {
          mist.dot(
            1385 + distance * 0.61 + (x - 0.5) * 190 - life * 112 * y - turn * 65,
            305 + life * life * 165 - life * (330 + 170 * wallHit) * y,
            2 + rand[i + 3] * 8,
            (1 - life) * (0.5 + wallHit * 0.5),
          );
        }
      }
      for (let i = 4800; i < (mobile ? 14400 : 24400); i += 4) {
        const life = (rand[i] + (menu ? t * 9 : distance) * (0.13 + 0.19 * rand[i + 2])) % 1;
        const side = i % 8 === 0 ? -1 : 1,
          spread = rand[i + 1],
          height = rand[i + 2],
          size = rand[i + 3];
        const trail = life * life * 530;
        const strength = 1 + Math.max(0, -side * turn) * 0.85 + r.land * 2 + Math.abs(slash);
        const lateral = side * (157 + life * (88 + spread * 260) * strength) - trail * (0.42 + turn * 0.34);
        const x = bx + scale * lateral,
          y = by + scale * (trail + 30 + side * turn * 25 - 320 * life * height * height * strength);
        const front = i % 20 === 0;
        (front ? splash : mist).dot(
          x,
          y,
          (1.3 + size * 5 + life * life * 28) * scale,
          (1 - life * 0.58) * contact * (front ? 0.65 : 0.82),
          1 + life * 4,
          -side * 0.54 + 0.36 + turn * 0.3,
        );
      }
      mist.flush();
      splash.flush();
      renderer.render(scene, cam);
    }
    return render;
  }
  return { create };
})();
