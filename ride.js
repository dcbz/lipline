(function (root) {
  const { Ocean, spots, clamp, WALL } = typeof module === 'undefined' ? root.Surf : require('./ocean.js');
  function create(key, wave = 0) {
    const sea = new Ocean(key, wave);
    return {
      key,
      wave,
      sea,
      spot: spots[key],
      x: 0,
      z: 0,
      t: 0,
      y: sea.height(0, 0),
      vx: 0,
      speed: 9.36,
      vy: 0,
      pitch: 0,
      roll: 0,
      air: 0,
      spin: 0,
      angle: 0,
      launch: 0,
      land: 0,
      bank: 0,
      lean: 0,
      tube: 0,
      danger: 0,
      duck: 0,
      height: 0,
      boost: 0.78,
      lip: 0,
      cool: 0,
      flash: 0,
      points: 0,
      crash: 0,
      cue: '',
      event: '',
      ramp: -1,
    };
  }
  function step(r, c, dt) {
    const { sea } = r;
    sea.advance(dt);
    r.t += dt;
    const award = (s, pts) => {
      r.points += pts;
      r.flash = 0.8;
      r.event = s + '  +' + pts;
    };
    for (const k of ['land', 'flash', 'cool', 'bank', 'lip']) r[k] = Math.max(0, r[k] - dt);
    r.cue = '';
    r.ramp = -1;
    if (r.crash) {
      r.crash += dt;
      return;
    }
    const water = sea.sample(r.x, r.z);
    const lip = sea.lip(r.z);
    const off = r.x - lip.x;
    r.inTube = off > 1.05 && off < lip.reach && lip.h + 1.1 > water.y + 0.45 && !r.air;
    r.tube += r.inTube ? dt : 0;
    r.lean += (clamp(c.steer || 0, -1, 1) - r.lean) * dt * 7;
    r.duck += ((c.dive && !r.air ? 1 : 0) - r.duck) * dt * 6;
    if (c.lip) r.lip = 0.32;
    if (!r.air) {
      const drive = c.up && !c.dive,
        boost = drive && c.boost && r.boost > 0.005;
      r.boost = clamp(r.boost + dt * (boost ? -0.29 : c.boost ? 0 : 0.13));
      // Project gravity onto the local tangent plane. A trimmed rail opposes the
      // cross-face pull; the rider can deliberately overpower it in either direction.
      const g = 9.81 / (1 + water.sx ** 2 + water.sz ** 2);
      const grip = clamp(r.speed / 7) * clamp(lip.h / 2);
      const trim = grip * clamp((off - 4.95) * 0.66, -2.6, 3.2);
      const drag = 0.047 * (r.speed - water.uz) * Math.abs(r.speed - water.uz);
      const thrust = (drive ? 1.22 : 0) + (boost ? 2.55 : 0);
      const trimSpeed = grip * clamp((4.9 - off) * 0.46, -2.3, 2.6);
      const az = -g * water.sz + thrust - drag + trimSpeed - r.duck * 3.1 - Math.abs(r.lean) * 0.65;
      r.speed = clamp(r.speed + az * dt, 0, 17);
      const edge = 13 * (r.lean - (c.back ? 0.46 : 0) + (drive ? 0.09 : 0));
      const ax = -g * water.sx + edge - 2.9 * r.vx + 0.48 * water.ux - grip * 3.86 - trim;
      r.vx = clamp(r.vx + ax * dt, -5, 5);
      // Read the approaching water at board and nose, including the opposing current.
      const nose = sea.sample(r.x + r.vx * 0.17, r.z + r.speed * 0.17);
      const impulse = Math.max(nose.rebound, water.rebound);
      const climbing = nose.y - water.y;
      if (impulse > 0.22 && r.speed > 6 && r.duck < 0.4 && !r.cool && off > 1 && off < 9) {
        r.ramp = 1;
        r.cue = 'LIP!';
        if (r.lip > 0) {
          r.launch = r.vy = clamp(3.5 + 0.19 * r.speed + impulse + climbing, 4.6, 8.7);
          r.air = 0.001;
          r.lip = 0;
          r.flash = 0;
          r.cue = '';
          r.roll = 0;
          r.ramp = -1;
        }
      } else if (r.lip > 0 && r.lip < 0.08 && !r.cool && r.duck < 0.4) {
        r.bank = 0.5;
        r.cool = 0.84;
        r.lip = 0;
        r.vx += off > 5 ? -2 : 2;
        if (Math.abs(r.lean) > 0.38) award('SLASH', 120);
      }
      const lost = off < 0.82 || off > 10 || r.speed < 4.6 || r.x > WALL - 1;
      r.danger = clamp(r.danger + dt * (lost ? 1.65 : -2.3));
      if (r.danger > 0.05) r.cue = off > 5 ? '←  CUT BACK' : 'DRIVE OUT  →';
      if (r.danger >= 1 || r.x > WALL - 0.55) {
        r.crash = 0.01;
        return;
      }
    } else {
      r.vx += (r.lean * 1.5 - r.vx * 0.52) * dt;
      if (r.lip && r.vy > 0 && !r.roll) {
        r.roll = r.air;
        r.spin = r.lean < 0 ? -1 : 1;
        r.lip = 0;
      }
    }
    r.x += r.vx * dt;
    r.z += r.speed * dt;
    const surface = sea.height(r.x, r.z);
    r.surface = surface;
    if (r.air) {
      r.y += r.vy * dt - 4.905 * dt * dt;
      r.vy -= 9.81 * dt;
      r.air += dt;
      r.height = Math.max(0, r.y - surface);
      if (r.roll) r.angle = r.spin * 2 * Math.PI * clamp((r.air - r.roll) / 0.86);
      if (r.y <= surface && r.vy < 0) {
        const impact = water.sx * r.vx + water.sz * r.speed - r.vy;
        if (impact > 14 || Math.cos(r.angle) < 0.25 || off < 0.6 || off > 11) {
          r.crash = 0.01;
          return;
        }
        award(r.roll ? 'INVERT' : 'WEDGE AIR', Math.round(r.air * 410) + (r.roll ? 440 : 0));
        r.y = surface;
        r.height = r.air = r.roll = r.angle = r.vy = 0;
        r.cool = 0.5;
        r.land = 0.52;
        r.boost = clamp(r.boost + 0.26);
      }
    } else r.y = surface;
    r.points += dt * r.speed * (r.inTube ? 14 : 2.8);
  }
  const api = { create, step, spots, clamp };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Line = api;
})(globalThis);
