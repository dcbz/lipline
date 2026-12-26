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
    return new THREE.MeshToonMaterial({ color, gradientMap: toonGrad });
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
    const skin = toonMat(0xdf8960);
    const suit = toonMat(0x262530); // charcoal neoprene
    const suit2 = toonMat(0x24222b); // ink boardshorts
    const dark = toonMat(0x171d29);
    const white = toonMat(0xf2efe4);
    const hair = toonMat(0x4a3320);
    const deck = toonMat(0xffdb52); // sunflower deck
    const railc = toonMat(0xf64636); // dark rails
    const slick = toonMat(0xe8ece6); // white PE slick
    const fin = toonMat(0x29bcc3); // blue swim fins

    // ---------- the board: bodyboard plan-form — wide rounded nose, rail taper, swallow tail ----------
    const mkBoardShape = () => {
      const s = new THREE.Shape();
      s.moveTo(0, 0.98);
      s.quadraticCurveTo(0.235, 0.965, 0.33, 0.66); // nose round
      s.bezierCurveTo(0.365, 0.42, 0.345, 0.05, 0.315, -0.3); // rail to the waist
      s.bezierCurveTo(0.3, -0.58, 0.325, -0.82, 0.295, -0.965); // flare into the tail wings
      s.lineTo(0.105, -0.9);
      s.quadraticCurveTo(0.045, -0.84, 0.035, -0.72); // right lobe of the swallow notch
      s.lineTo(0, -0.685); // notch apex (center)
      s.lineTo(-0.035, -0.72);
      s.quadraticCurveTo(-0.045, -0.84, -0.105, -0.9);
      s.lineTo(-0.295, -0.965);
      s.bezierCurveTo(-0.325, -0.82, -0.3, -0.58, -0.315, -0.3);
      s.bezierCurveTo(-0.345, 0.05, -0.365, 0.42, -0.33, 0.66);
      s.quadraticCurveTo(-0.235, 0.965, 0, 0.98);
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
        pa.setY(i, pa.getY(i) + (0.055 * sstep(0.5, 1.0, z) + 0.022 * sstep(0.48, 0.98, -z)));
      }
      geo.computeVertexNormals();
      return geo;
    };
    boardMesh = new THREE.Mesh(mkBoard(0.042, 0.015, 1), [deck, railc]);
    boardMesh.position.y = 0.02;
    boardMesh.userData.nool = true;
    const boardSlick = new THREE.Mesh(mkBoard(0.01, 0.007, 0.968), [slick, slick]);
    boardSlick.position.y = -0.016;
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
    boardGrp.scale.set(1.02, 1.2, 0.58); // chest-length board, nose at the chin
    boardGrp.position.z = 0.15;
    riderGrp.add(boardGrp);

    // Anatomical lofts: connected elliptical cross-sections for each muscle group.
    // Geometry is authored in metres; the board and body have independent profiles.
    const teal = toonMat(0x08aaaa),
      seam = toonMat(0x52616b),
      hairMat = toonMat(0x30261f);
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    function loft(rings, mat, parent = riderGrp, panel = false) {
      const points = [],
        inds = [],
        colors = [],
        seg = 24;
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
        mat = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: toonGrad });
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
    // Each limb is a joined pair of organic tapered segments. Local +Z points to its end.
    function segment(parent, mat, profile) {
      return loft(
        profile.map(([z, rx, ry]) => [z, 0, rx, ry]),
        mat,
        parent,
      );
    }
    function limb(matA, matB, profA, profB) {
      const group = new THREE.Group(),
        lower = new THREE.Group();
      const upperMesh = segment(group, matA, profA),
        lowerMesh = segment(lower, matB, profB);
      group.add(lower);
      riderGrp.add(group);
      return { group, lower, upperMesh, lowerMesh };
    }
    function pose(pair, origin, joint, end) {
      const d = joint.clone().sub(origin),
        e = end.clone().sub(joint);
      pair.group.position.copy(origin);
      pair.group.quaternion.setFromUnitVectors(v(0, 0, 1), d.clone().normalize());
      pair.upperMesh.scale.z = d.length();
      pair.lower.position.copy(
        joint.clone().sub(origin).applyQuaternion(pair.group.quaternion.clone().invert()),
      );
      const local = e.clone().normalize().applyQuaternion(pair.group.quaternion.clone().invert());
      pair.lower.quaternion.setFromUnitVectors(v(0, 0, 1), local);
      pair.lowerMesh.scale.z = e.length();
    }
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
      const arm = limb(skin, skin, armProfile, foreProfile);
      const sleeve = segment(arm.group, suit, [
        [0, 0.045, 0.046],
        [0.045, 0.056, 0.055],
        [0.126, 0.053, 0.05],
      ]);
      sleeve.scale.setScalar(1.04);
      const hand = ball(skin, [0.028, 0.019, 0.047], [0, 0, 0], arm.lower);
      for (let i = 0; i < 3; i++)
        tubeLine(
          [
            [-0.015 + i * 0.012, 0.014, -0.013],
            [-0.015 + i * 0.012, 0.016, 0.023],
          ],
          0.0016,
          dark,
          hand,
        );
      const leg = limb(suit2, skin, thighProfile, calfProfile);
      // Short bodyboarding fin, not a dive fin: asymmetrical rounded trapezoid, rubber ribs.
      const finGroup = new THREE.Group();
      leg.lower.add(finGroup);
      ball(dark, [0.045, 0.035, 0.085], [0, 0, 0.038], finGroup);
      const fs = new THREE.Shape();
      fs.moveTo(-0.037, 0);
      fs.quadraticCurveTo(-0.044, 0.06, -0.083, 0.124);
      fs.quadraticCurveTo(-0.09, 0.17, -0.077, 0.225);
      fs.quadraticCurveTo(0, 0.25, 0.083, 0.208);
      fs.quadraticCurveTo(0.086, 0.14, 0.038, 0.02);
      fs.closePath();
      const fg = new THREE.ExtrudeGeometry(fs, {
        depth: 0.009,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 2,
        steps: 1,
        curveSegments: 10,
      });
      fg.rotateX(Math.PI / 2);
      const flipper = new THREE.Mesh(fg, fin);
      flipper.position.z = 0.045;
      finGroup.add(flipper);
      for (let i of [-1, 1])
        tubeLine(
          [
            [i * 0.025, 0.006, 0.075],
            [i * 0.056, 0.007, 0.15],
            [i * 0.065, 0.006, 0.237],
          ],
          0.002,
          dark,
          finGroup,
        );
      ball(dark, [0.049, 0.033, 0.076], [0, 0.008, 0.061], finGroup);
      pairs.push({ side, arm, hand, leg, finGroup });
    }
    riderGrp.userData.pairs = pairs;
    riderGrp.userData.pose = pose;
    for (let i = 0; i < 24; i++) {
      const a = i * 2.399,
        u = Math.sin(a),
        w = Math.cos(a);
      const lock = ball(
        hairMat,
        [0.022, 0.019, 0.048],
        [u * 0.059, 0.055 + 0.028 * Math.cos(i * 6.7), 0.02 + w * 0.054],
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
    headGrp.scale.setScalar(1.14);
    for (const pair of pairs) {
      pair.finGroup.scale.set(0.95, 1.1, 1.17);
      pair.leg.upperMesh.scale.x = 1.09;
      pair.leg.upperMesh.scale.y = 1.14;
      ball(suit2, [0.089, 0.078, 0.124], [pair.side * 0.069, 0.145, -0.252]);
      ball(skin, [0.044, 0.042, 0.044], [0, 0, 0], pair.leg.lower);
      ball(skin, [0.038, 0.036, 0.036], [0, 0, 0], pair.arm.lower);
      ball(suit, [0.051, 0.056, 0.066], [pair.side * 0.173, 0.205, 0.342]);
    }
    addOutlines(riderGrp);

    scene.add(riderGrp);
  }
  buildRiderMesh();
  const v = (...a) => new THREE.Vector3(...a);
  return (r, pitch, bank, yaw) => {
    const air = r.air > 0,
      t = r.t;
    riderGrp.position.set(r.x, r.y + 0.105 - 0.68 * r.duck, -r.z);
    riderGrp.rotation.set(-pitch, Math.PI - yaw, bank + r.angle, 'YXZ');
    if (r.crash) riderGrp.rotation.z += r.crash * 7;
    for (const p of riderGrp.userData.pairs) {
      const s = p.side,
        kick = Math.sin(t * 8 + s * 1.57) * (0.032 + (r.boost < 0.65 ? 0.03 : 0));
      const grip = v(s * 0.307, 0.08, 0.492),
        elbow = v(s * 0.326, 0.159 + bank * s * 0.036, 0.125);
      riderGrp.userData.pose(p.arm, v(s * 0.175, 0.21, 0.35), elbow, grip);
      p.hand.position.z = grip.distanceTo(elbow);
      const hip = v(s * 0.073, 0.126, -0.24);
      const knee = v(s * 0.103, 0.103 + (air ? 0.09 : 0) + kick * 0.4, -0.576);
      const ankle = v(s * 0.121, 0.128 + (air ? 0.28 : 0.033) - kick, -0.934);
      riderGrp.userData.pose(p.leg, hip, knee, ankle);
      p.finGroup.position.z = ankle.distanceTo(knee);
      p.finGroup.quaternion.copy(p.leg.group.quaternion).multiply(p.leg.lower.quaternion).invert();
      p.finGroup.rotateY(Math.PI + s * 0.075);
      p.finGroup.rotateX(kick + 0.026);
    }
    headGrp.rotation.set(pitch * 0.6, -r.lean * 0.27, -bank * 0.46);
  };
}
