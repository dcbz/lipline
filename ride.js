// Metres and seconds, x positive toward the breakwall, z down the line.
// The wave moves independently of the player. A faster line reaches the ramp earlier.
(function (root) {
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const bell = (v) => Math.exp(-v * v);
  const spots = {
    right: { length: 13, peaks: [7.4], lanes: [0], power: 1, hollow: 0.75 },
    slab: { length: 10, peaks: [5.5], lanes: [-1], power: 1.22, hollow: 1.25 },
    wedge: { length: 12, peaks: [4.5, 8.8], lanes: [0.65, -0.75], power: 1.16, hollow: 1 },
  };
  const wall = 11;
  function section(spot, i, wave, time) {
    const shift = wave === 0 ? 0 : Math.sin(wave * 7.4 + i * 3.1);
    const lane = spot.lanes[i] + shift * 0.85;
    const meet = spot.peaks[i] + shift * 0.4;
    const age = time - meet;
    const hit = (wall - lane) / 5.6;
    // Incident pulse heads out, reverses its transverse velocity at the rock wall.
    const x = wall - Math.abs(age + hit) * 5.6;
    const reflected = age >= -hit;
    const z = meet * 9.55 + age * 1.4;
    const strength = clamp((age + hit + 0.95) * 1.6) * clamp((1.95 - age) * 1.4);
    return { x, z, lane, age, strength, reflected, impact: bell((age + hit) * 5), power: spot.power };
  }
  // Same travelling crest sampled by the surface mesh and the rider.
  function swell(s, x, z) {
    if (!s || !s.strength) return 0;
    const dx = x - s.x;
    const d = z - s.z - (s.reflected ? 0.67 : -0.67) * dx;
    const wash = 1.38 * bell(dx / 6.2) * bell(d / (d > 0 ? 1.25 : 2.55));
    const peak = bell((x - s.lane) / 3.8) * bell((z - s.z + 0.38 * (x - s.lane)) / 2.9);
    const ripple = 0.32 * bell(dx / 5) * bell((d + 3.6) / 0.98);
    return s.strength * s.power * (wash * (1 + peak * 0.57) + peak * 0.95 + ripple);
  }
  function create(key, wave = 0) {
    const spot = spots[key];
    return {
      key,
      spot,
      wave,
      t: 0,
      x: 0,
      z: 0,
      vx: 0,
      speed: 8.9,
      boost: 0.78,
      lean: 0,
      height: 0,
      vy: 0,
      air: 0,
      flight: 0,
      roll: 0,
      duck: 0,
      lip: 0,
      cool: 0,
      bank: 0,
      points: 0,
      tube: 0,
      danger: 0,
      foam: 0,
      crash: 0,
      launch: 0,
      land: 0,
      sections: [],
      used: new Set(),
      cue: '',
      event: '',
      flash: 0,
    };
  }
  function step(r, c, dt) {
    const p = r.spot;
    const decay = (k) => (r[k] = Math.max(0, r[k] - dt));
    const award = (label, score) => {
      r.points += score;
      r.event = label + '  +' + score;
      r.flash = 0.82;
    };
    r.t += dt;
    decay('land');
    decay('flash');
    decay('cool');
    decay('bank');
    r.sections = p.peaks.map((_, i) => section(p, i, r.wave, r.t));
    r.close = clamp((r.t - p.length + 1.6) / 1.6);
    r.cue = '';
    if (r.crash) {
      r.crash += dt;
      return;
    }
    const steer = clamp(c.steer, -1, 1);
    const drive = c.up && !c.dive;
    const boosting = drive && c.boost && r.boost > 0;
    r.boost = clamp(r.boost + dt * (boosting ? -0.29 : c.boost ? 0 : 0.118));
    r.duck += ((c.dive && !r.air ? 1 : 0) - r.duck) * dt * 7;
    r.lean += (steer - r.lean) * dt * 8;
    const line = (drive ? 0.075 : 0) - (c.back ? 0.55 : 0);
    const pocket = -2.3 + 0.55 * Math.sin(r.t * 1.85 + r.wave);
    r.vx +=
      dt *
      (r.air
        ? steer * 3 - r.vx * 1.45
        : 13 * (r.lean + line) - r.vx * 3.25 - r.x * 0.83 + Math.cos(r.t * 2.5) * 0.6);
    r.x = clamp(r.x + r.vx * dt, -5, 5);
    const target =
      8.85 +
      (drive ? 1.3 : 0) +
      (boosting ? 2.3 : 0) +
      0.75 * bell((r.x - pocket) / 1.6) -
      r.duck * 3.2 -
      Math.abs(r.lean) * 0.75 -
      r.close * 2;
    r.speed += (target - r.speed) * dt * (r.air ? 0.3 : 1.6);
    r.z += r.speed * dt;
    r.inTube = r.x < pocket + 0.35 && !r.air && r.duck < 0.5;
    r.tube += r.inTube ? dt : 0;
    r.points += dt * r.speed * (r.inTube ? 14 : 2.8);
    r.danger = clamp(r.danger + dt * ((r.x < pocket - 1.36 || r.x > 4.25) && !r.air ? 1.45 : -2));
    if (r.danger > 0.12) r.cue = r.x > 0 ? '←  CUT BACK' : 'DRIVE OUT  →';
    if (r.danger >= 1) {
      r.crash = 0.01;
      return;
    }
    r.lip = c.lip ? 0.32 : Math.max(0, r.lip - dt);
    r.surface = 0;
    r.ramp = -1;
    for (let i = 0; i < r.sections.length; i++) {
      const s = r.sections[i];
      const h = swell(s, r.x, r.z);
      r.surface += h;
      if (r.air || !s.reflected || !s.strength || r.used.has(i) || r.duck > 0.4) continue;
      const offset = s.lane - r.x,
        distance = s.z - r.z;
      if (distance > 0 && distance < 16 && Math.abs(offset) > 1.6)
        r.cue = offset > 0 ? 'WEDGE  →' : '←  WEDGE';
      if (h > 0.31 && Math.abs(offset) < 2.2 && distance > -2.3 && r.speed > 7) {
        r.ramp = i;
        r.cue = 'LIP!';
        if (r.lip > 0 && !r.cool) {
          r.used.add(i);
          r.vy = 4.25 + Math.min(2.9, h * 0.7 + r.speed * 0.065);
          r.launch = r.vy;
          r.flight = (2 * r.vy) / 9.81;
          r.air = 0.001;
          r.lip = 0;
          r.roll = 0;
          r.cue = '';
          r.flash = 0;
        }
      }
    }
    if (r.air) {
      r.air += dt;
      r.height += r.vy * dt - 4.905 * dt * dt;
      r.vy -= 9.81 * dt;
      if (r.lip && r.air < r.flight * 0.52 && !r.roll) {
        r.roll = r.air;
        r.spin = r.lean < 0 ? -1 : 1;
        r.lip = 0;
      }
      if (r.height <= 0) {
        if (Math.abs(r.x) > 4.3) {
          r.crash = 0.01;
          return;
        }
        award(r.roll ? 'INVERT' : 'WEDGE AIR', Math.round(r.launch * 90) + (r.roll ? 440 : 0));
        r.height = r.vy = r.air = r.roll = 0;
        r.land = 0.52;
        r.cool = 0.34;
        r.boost = clamp(r.boost + 0.3);
      }
    } else if (r.lip > 0 && r.lip < 0.09 && !r.cool && r.duck < 0.4) {
      r.bank = 0.55;
      r.cool = 0.98;
      r.lip = 0;
      r.vx += r.x > 0 ? -3 : 3;
      if (Math.abs(r.lean) > 0.36) award('SLASH', 120);
    }
  }
  const api = { create, step, spots, swell, clamp };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Line = api;
})(globalThis);
