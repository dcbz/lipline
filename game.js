'use strict';
/* =====================================================================
   LIPLINE — a physics-based bodyboarding game
   Shallow-water-equation ocean · dynamic sandbars · wedges · barrels
   ===================================================================== */
const HEADLESS = (typeof window === 'undefined');

/* ============================= 0. utils ============================= */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

// seeded hash noise
function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi;
  const u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, s) { return vnoise(x, y, s) * 0.55 + vnoise(x * 2.1, y * 2.1, s ^ 911) * 0.28 + vnoise(x * 4.3, y * 4.3, s ^ 3131) * 0.17; }
function sn(x, y, s) { return fbm(x, y, s) * 2 - 1; } // signed fbm, ~[-1,1]

/* ============================ 1. constants =========================== */
/* BIG-WAVE MODE: everything scaled ~8.4x in length, ~20x in height.
   A 2400 m domain, 60 m deep offshore water, 15 s groundswell:
   35-45 m walls breaking over a bar at 5-9 m depth.  */
const G0 = 9.81;
const N = 304;               // grid cells per side
const L = 2400;              // domain side length (m)
const DX = L / (N - 1), IDX = 1 / DX, L2 = L / 2;
const NN = N * N;
const Z_SHORE = 1080;        // world z where still depth reaches zero (beach)
const WORLD0 = -L2;          // cell i -> x = WORLD0 + i*DX

/* ========================= 2. grid fields ============================ */
const eta = new Float32Array(NN);
const etaPrev = new Float32Array(NN);
const D = new Float32Array(NN);     // still-water depth (>=0)
const U = new Float32Array(NN);     // face velocity x (at face between i-1,i)
const V = new Float32Array(NN);     // face velocity z
const U0 = new Float32Array(NN), V0 = new Float32Array(NN);
const env = new Float32Array(NN);   // wave envelope (max-decay of |eta|)
const brk = new Float32Array(NN);   // breaking intensity
const fmd = new Float32Array(NN);   // foam
const crl = new Float32Array(NN);   // curl / lip mask
const crest = new Float32Array(NN); // crest-top mask
const Cu = new Float32Array(NN), Cv = new Float32Array(NN); // mean current (ripps)
const pTmp = new Float32Array(NN);
const spX = new Float32Array(N);    // x-edge sponge

let simT = 0;

/* ======================== 3. spots / swell =========================== */
const SPOTS = {
  right: { name: 'THE RIGHT', ang1: 18, T1: 18.0, wedge: 0.55, barK: 1.0, peakX: 60, seed0: 7717, desc: 'Punchy right-hand peak over a zig-zag bar. Wedges when the second swell lands.' },
  slab:  { name: 'SLAB POINT', ang1: -26, T1: 19.5, wedge: 0.30, barK: 1.25, peakX: -20, seed0: 5531, desc: 'Heavy, steep slabs firing over a shallow reef shelf. Big barrels, less room.' },
  wedge: { name: 'WEDGE REEF', ang1: 8, T1: 17.0, wedge: 0.95, barK: 0.8, peakX: -70, seed0: 9011, desc: 'Two crossing swells. Vertical walls, double-overhead wedges, rocket sections.' },
};
let swell = { T1: 18, L1: 506, ang1: 0.28, base: 10, T2: 22, L2w: 754, wedge: 0.5, seed: 1, peakX: 0, barK: 1 };

/* bathymetry generator */
let bathySeed = 12345;
function buildBathymetry() {
  const s = bathySeed;
  const barZ = 600, barSig = 110, slopeZ = -600;
  for (let j = 0; j < N; j++) {
    const z = WORLD0 + j * DX;
    for (let i = 0; i < N; i++) {
      const x = WORLD0 + i * DX;
      let d;
      if (z < slopeZ) d = 60.0;
      else d = 60.0 * (1 - Math.pow((z - slopeZ) / (Z_SHORE - slopeZ), 2.0));
      // longshore zig-zag bar: the plunge zone (crest ~5-8 m)
      const zig = sn(x * 0.0014 + swell.peakX * 0.0012, 0, s ^ 55); // bar wiggles in z
      const bz = barZ + zig * 130;
      const dz = (z - bz) / barSig;
      d -= (13 * swell.barK + 4 * sn(x * 0.006, z * 0.006, s ^ 91)) * Math.exp(-dz * dz);
      // reef peak (sandbar bump)
      const px = swell.peakX + sn(0, 3, s ^ 17) * 150, pz = 700;
      const rx = (x - px) / 290, rz = (z - pz) / 200;
      d -= 10 * Math.exp(-(rx * rx + rz * rz));
      // rip channels: deep slots across the bar at 2 spots
      for (let c = 0; c < 2; c++) {
        const cx = px + (c === 0 ? -470 : 410) + sn(c * 7 + 1, 2, s ^ 23) * 70;
        const q = (x - cx) / 95;
        d += 9 * Math.exp(-q * q) * sstep(430, 530, z) * (1 - sstep(790, 930, z));
      }
      // seabed rubble
      d -= 0.6 * sn(x * 0.0025 + 11, z * 0.0025, s ^ 451);
      // submerged shelf: the bar stays wet (min ~4.5 m), beach shallows naturally
      if (z < Z_SHORE - 110) d = Math.max(d, 4.5);
      D[i + j * N] = Math.max(0, d);
    }
  }
}

/* ============================ 4. sampling ============================ */
function smp(f, x, z) {
  let gx = (x - WORLD0) * IDX - 0.5, gz = (z - WORLD0) * IDX - 0.5;
  gx = clamp(gx, 0, N - 1.001); gz = clamp(gz, 0, N - 1.001);
  const i = gx | 0, j = gz | 0, tx = gx - i, tz = gz - j, k = i + j * N;
  const a = f[k], b = f[k + 1], c = f[k + N], d = f[k + N + 1];
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}
function cellIdx(x, z) {
  const i = clamp(((x - WORLD0) * IDX - 0.5 + 0.5) | 0, 0, N - 1);
  const j = clamp(((z - WORLD0) * IDX - 0.5 + 0.5) | 0, 0, N - 1);
  return i + j * N;
}
function gradEta(x, z) { // returns [gx, gz] in eta-per-metre
  const i = clamp(((x - WORLD0) * IDX) | 0, 1, N - 2), j = clamp(((z - WORLD0) * IDX) | 0, 1, N - 2);
  const k = i + j * N;
  return [(eta[k + 1] - eta[k - 1]) * 0.5 * IDX, (eta[k + N] - eta[k - N]) * 0.5 * IDX];
}
function faceVel(x, z) { // bilinear-ish average of face velocities -> [u,v]
  const i = clamp(((x - WORLD0) * IDX) | 0, 1, N - 2), j = clamp(((z - WORLD0) * IDX) | 0, 1, N - 2);
  const k = i + j * N;
  return [0.25 * (U[k] + U[k + 1] + U[k - N] + U[k + 1 - N]), 0.25 * (V[k] + V[k + N] + V[k - 1] + V[k + N - 1])];
}

/* =========================== 5. wave maker =========================== */
let setEnv1 = 0.7, setEnv2 = 0.5, bigOne = 0;
function updateSwellEnvelope(dt) {
  const t = simT;
  const n1 = fbm(t * 0.021, 0.5, swell.seed ^ 3);
  const target = clamp(0.5 + n1 * 1.05, 0.42, 1.4);
  setEnv1 += (target - setEnv1) * clamp(dt * 0.5, 0, 1);
  bigOne = Math.max(0, setEnv1 - 1.05) * 0.5;
  const n2 = fbm(t * 0.013 + 40, 7.7, swell.seed ^ 77);
  setEnv2 = clamp((n2 - 0.5) * 2.0, 0, 1) * swell.wedge;
}
function genSouth(x, t) {
  const A = swell.base * (setEnv1 + bigOne);
  const phi = TAU * (t / swell.T1 + x * Math.sin(swell.ang1) / swell.L1) + 0.9;
  // Stokes-like: peaked crest, flat trough
  let w = A * (Math.sin(phi) + 0.09 * Math.sin(2 * phi + 0.6) + 0.03 * Math.sin(3 * phi) + 0.04 * Math.pow(Math.max(0, Math.sin(phi)), 3));
  w *= 0.85 + 0.45 * fbm(x * 0.0022 + t * 0.008, 3.3, swell.seed ^ 11); // grouping
  return w;
}
function genWest(x, z, t) {
  const A = swell.base * 0.85 * setEnv2;
  const phi = TAU * (t / swell.T2 + (z - x * 0.42) / swell.L2w);
  return A * Math.sin(phi);
}

/* ======================= 6. solver step (SWE) ======================== */
function simStep(dt) {
  // -- momentum -------------------------------------------------------
  // U faces: i in [1, N-2] interior; i=0 (domain edge) and i=N-1 (east wall) kept 0
  for (let j = 0; j < N; j++) {
    const jN = j * N;
    U[jN] = 0; U[jN + N - 1] = 0;
    for (let i = 1; i < N - 1; i++) {
      const k = jN + i;
      let u = U[k] - dt * G0 * (eta[k] - eta[k - 1]) * IDX;
      const hb = (Math.max(0, brk[k]) + Math.max(0, brk[k - 1])) * 0.5;
      u *= Math.max(0, 1 - dt * 2.2 * Math.max(0, hb - 0.85) * (crest[k] + crest[k - 1]) * 0.5);
      const hA = 0.5 * (D[k] + D[k - 1]) + 0.25 * (eta[k] + eta[k - 1]);
      if (hA < 0.04) u = 0;
      // weak x-diffusion to quiet the computational mode
      u += 0.0015 * (U[k + 1] + U[k - 1] - 2 * u);
      U[k] = u;
    }
  }
  for (let j = 1; j < N - 1; j++) {
    const jN = j * N;
    for (let i = 0; i < N; i++) {
      const k = jN + i;
      let v = V[k] - dt * G0 * (eta[k] - eta[k - N]) * IDX;
      const hb = (Math.max(0, brk[k]) + Math.max(0, brk[k - N])) * 0.5;
      const cm = (crest[k] + crest[k - N]) * 0.5;
      v *= Math.max(0, 1 - dt * 2.6 * Math.max(0, hb - 0.85) * cm);
      const hA = 0.5 * (D[k] + D[k - N]) + 0.25 * (eta[k] + eta[k - N]);
      if (hA < 0.04) v = 0;
      v += 0.0015 * (V[k + N] + V[k - N] - 2 * v);
      V[k] = v;
    }
  }
  for (let i = 0; i < N; i++) { V[i] = 0; V[i + (N - 1) * N] = 0; }
  // -- continuity ------------------------------------------------------
  for (let j = 0; j < N; j++) {
    const jN = j * N;
    for (let i = 0; i < N; i++) {
      const k = jN + i;
      const fR = i < N - 1 ? Math.max(0.02, 0.5 * (D[k] + D[k + 1]) + 0.25 * (eta[k] + eta[k + 1])) * U[k + 1] : 0;
      const fL = i > 0 ? Math.max(0.02, 0.5 * (D[k] + D[k - 1]) + 0.25 * (eta[k] + eta[k - 1])) * U[k] : 0;
      const fT = j < N - 1 ? Math.max(0.02, 0.5 * (D[k] + D[k + N]) + 0.25 * (eta[k] + eta[k + N])) * V[k + N] : 0;
      const fB = j > 0 ? Math.max(0.02, 0.5 * (D[k] + D[k - N]) + 0.25 * (eta[k] + eta[k - N])) * V[k] : 0;
      let e = eta[k] - dt * (fR - fL + fT - fB) * IDX;
      eta[k] = e;
    }
  }
  // light LF filter (kills grid-mode noise, leaves resolved waves alone)
  // (none — face diffusion above suffices; per-step eta filtering was attenuating swell)
  // -- boundaries ------------------------------------------------------
  // south: inflow (Dirichlet elevation; the staggered velocity follows from momentum)
  for (let i = 0; i < N; i++) {
    const x = WORLD0 + i * DX;
    eta[i] = genSouth(x, simT);
    U[i] = 0;
  }
  // north: beach absorption
  for (let i = 0; i < N; i++) {
    eta[i + (N - 1) * N] = 0; eta[i + (N - 2) * N] *= 1 - 0.45 * clamp(dt * 60, 0, 2);
    V[i + (N - 1) * N] = 0; V[i + (N - 2) * N] *= 1 - 0.6 * clamp(dt * 60, 0, 2);
  }
  // x-edges: sponge; west edge doubles as the wedge inflow
  const spw = clamp(dt * 60, 0, 2.5);
  for (let j = 0; j < N; j++) {
    const jN = j * N, z = WORLD0 + j * DX;
    for (let i = 0; i < N; i++) {
      const k = jN + i;
      const se = 1 - (1 - spX[i]) * spw;
      eta[k] *= se; U[k] *= se; V[k] *= se;
    }
    const zi = sstep(-1200, -1050, z) * (1 - sstep(320, 470, z)); // outer-reef zone only
    for (let i = 0; i < 8; i++) {
      const x = WORLD0 + i * DX;
      const tgt = genWest(x, z, simT) * zi;
      const w = (1 - i / 8) * 0.5;
      eta[jN + i] = lerp(eta[jN + i], tgt, w);
      V[jN + i] = lerp(V[jN + i], tgt * Math.sqrt(G0 / Math.max(2, D[jN + i])) * 0.6, w);
    }
  }
  simT += dt;
}

/* ============== 7. envelope / breaking / foam / curl / currents ====== */
function updateFields(dtf) {
  const decay = Math.exp(-dtf / Math.max(2.5, swell.T1 * 0.75));
  const fdec = Math.exp(-dtf / 9);
  for (let j = 1; j < N - 1; j++) {
    const jN = j * N;
    for (let i = 1; i < N - 1; i++) {
      const k = jN + i;
      const e = eta[k], ae = e < 0 ? -e : e;
      const ev = ae > env[k] ? ae : env[k] * decay;
      env[k] = ev;
      const gx = (eta[k + 1] - eta[k - 1]) * 0.5 * IDX;
      const gz = (eta[k + N] - eta[k - N]) * 0.5 * IDX;
      const sl = Math.sqrt(gx * gx + gz * gz);
      const dk = D[k];
      const B1 = 2.35 * ev / Math.max(0.08, dk + 0.5 * ev); // breaker criterion H≈0.85h with H≈2·env
      const B2 = (sl / 0.7) * sstep(48, 20, dk);            // steep faces break in mid-depth too
      const b = Math.max(B1, B2);
      brk[k] = Math.max(brk[k] * Math.exp(-dtf / 0.16), b);
      crest[k] = sstep(0.2 * ev + 0.02, 0.62 * ev + 0.05, e);
      if (b > 0.85 && crest[k] > 0.25) {
        const g = (b - 0.85) * crest[k];
        fmd[k] = Math.min(1.6, fmd[k] + g * dtf * 1.1);
        crl[k] = Math.min(1.5, crl[k] + (b - 0.92) * crest[k] * dtf * 3.6);
      }
      fmd[k] *= Math.exp(-dtf / 4.5); crl[k] *= Math.exp(-dtf / 2.6);
      // radiation-stress-driven mean current (setup toward low env)
      const gex = (env[k + 1] - env[k - 1]) * 0.5 * IDX;
      const gez = (env[k + N] - env[k - N]) * 0.5 * IDX;
      const inv = 1 / Math.max(6.0, dk + 5);
      Cu[k] += -dtf * 0.045 * gex * ev * inv;
      Cv[k] += -dtf * 0.045 * gez * ev * inv + dtf * 0.12 * Math.max(0, b - 0.9) * crest[k] * inv;
      Cu[k] *= 0.999; Cv[k] *= 0.999;
    }
  }
  // curl propagates downwave (toward shore, +z): the lip value arriving at k comes from k-N
  const cAdv = Math.pow(0.85, dtf * 60), fAdv = Math.pow(0.50, dtf * 60);
  for (let j = N - 2; j >= 1; j--) {
    const jN = j * N;
    for (let i = 1; i < N - 1; i++) {
      const k = jN + i;
      crl[k] = Math.max(crl[k], cAdv * crl[k - N]);
    }
  }
  // foam creeps shoreward (whitewater runs)
  for (let j = N - 2; j >= 1; j--) {
    const jN = j * N;
    for (let i = 1; i < N - 1; i++) {
      const k = jN + i;
      fmd[k] = Math.max(fmd[k], fAdv * fmd[k - N] * (0.75 + 0.5 * fmd[k]));
    }
  }
  // project currents near-divergence-free -> rips through channels
  for (let j = 1; j < N - 1; j++) {
    const jN = j * N;
    for (let i = 1; i < N - 1; i++) {
      const k = jN + i;
      pTmp[k] = -( (Cu[k + 1] + Cu[k]) * 0.5 - (Cu[k] + Cu[k - 1]) * 0.5 + (Cv[k + N] + Cv[k]) * 0.5 - (Cv[k] + Cv[k - N]) * 0.5 ) * 0.5;
    }
  }
  for (let it = 0; it < 5; it++) {
    for (let j = 2; j < N - 2; j++) {
      const jN = j * N;
      for (let i = 2; i < N - 2; i++) {
        const k = jN + i;
        Cu[k] = pTmp[k] * 0.9 + 0.25 * (Cu[k + 1] + Cu[k - 1] + Cu[k + N] + Cu[k - N]);
        Cv[k] = pTmp[k] * 0.9 + 0.25 * (Cv[k + N] + Cv[k - N] + Cv[k + 1] + Cv[k - 1]);
      }
    }
  }
  // magnitude clamp
  for (let k = 0; k < NN; k++) {
    const m = Math.sqrt(Cu[k] * Cu[k] + Cv[k] * Cv[k]);
    if (m > 7) { const f2 = 7 / m; Cu[k] *= f2; Cv[k] *= f2; }
  }
}

/* ============================ 8. tubes =============================== */
const tubes = [];
const MAX_TUBES = 5;
function spawnTubeScan() {
  if (tubes.length >= MAX_TUBES) return;
  // systematic strided scan for the strongest unclaimed breaking crest over the bar
  let bi = -1, bj = -1, bestScore = 0;
  for (let j = 202; j < 268; j += 2) {
    const jN = j * N;
    for (let i = 6; i < N - 6; i += 2) {
      const k = jN + i;
      if (D[k] < 5 || D[k] > 28) continue;
      if (brk[k] < 1.05 || env[k] < 9) continue; // only plunger-grade breaks tube up
      if (eta[k] < 0.5 * env[k]) continue;
      const sc = brk[k] * 1.2 + env[k];
      if (sc <= bestScore) continue;
      const x = WORLD0 + i * DX, z = WORLD0 + j * DX;
      let dup = false;
      for (const tb of tubes) { if (dup) break; for (const p of tb.pts) {
        const ddx = p.x - x, ddz = p.z - z;
        if (ddx * ddx + ddz * ddz < 120 * 120) { dup = true; break; }
      } }
      if (!dup) { bi = i; bj = j; bestScore = sc; }
    }
  }
  if (bi < 0) return;
  session.tubeSpawns++;
  const best = bi + bj * N;
  const i0 = best % N, j0 = (best / N) | 0;
  // walk the contour both ways, projecting onto eta = const
  const eTar = eta[best];
  const pts = [];
  for (let dir = -1; dir <= 1; dir += 2) {
    let ci = i0, cj = j0;
    for (let st = 0; st < 7; st++) {
      const k = ci + cj * N;
      const gx = (eta[k + 1] - eta[k - 1]) * 0.5 * IDX, gz = (eta[k + N] - eta[k - N]) * 0.5 * IDX;
      const gl = Math.sqrt(gx * gx + gz * gz) + 1e-6;
      let tx = -gz / gl * dir, tz = gx / gl * dir;   // tangent
      ci = clamp(ci + tx * 1.9, 2, N - 3); cj = clamp(cj + tz * 1.9, 2, N - 3);
      const k2 = (ci | 0) + (cj | 0) * N;
      const g2x = (eta[k2 + 1] - eta[k2 - 1]) * 0.5 * IDX, g2z = (eta[k2 + N] - eta[k2 - N]) * 0.5 * IDX;
      const corr = (eTar - eta[k2]) / (g2x * g2x + g2z * g2z + 1e-5) * 0.9;
      ci -= g2x * corr * IDX; cj -= g2z * corr * IDX;
    }
  }
  // rebuild ordered spine: negative side then positive
  const walk = (dir) => {
    let ci = i0, cj = j0; const out = [];
    for (let st = 0; st < 8; st++) {
      out.push({ x: WORLD0 + ci * DX, z: WORLD0 + cj * DX });
      const k = clamp(ci | 0, 1, N - 2) + clamp(cj | 0, 1, N - 2) * N;
      const gx = (eta[k + 1] - eta[k - 1]) * 0.5 * IDX, gz = (eta[k + N] - eta[k - N]) * 0.5 * IDX;
      const gl = Math.sqrt(gx * gx + gz * gz) + 1e-6;
      ci = clamp(ci - gz / gl * dir * 1.9, 2, N - 3); cj = clamp(cj + gx / gl * dir * 1.9, 2, N - 3);
      const k2 = (ci | 0) + (cj | 0) * N;
      const g2x = (eta[k2 + 1] - eta[k2 - 1]) * 0.5 * IDX, g2z = (eta[k2 + N] - eta[k2 - N]) * 0.5 * IDX;
      const corr = (eTar - eta[k2]) / (g2x * g2x + g2z * g2z + 1e-5) * 0.9;
      ci -= g2x * corr * IDX; cj -= g2z * corr * IDX;
    }
    return dir < 0 ? out.reverse() : out;
  };
  const spine = [...walk(-1).slice(0, -1), ...walk(1)];
  const strength = clamp((brk[best] - 1.0) * 1.1 + (env[best] - 8) * 0.05, 0.25, 1.15);
  const r0 = clamp(env[best] * 0.45 * strength * 1.9, 4.5, 30);
  tubes.push({
    pts: spine, r: r0 * 0.8, rMax: r0, life: 0, maxLife: 45,
    mouth: null, alive: true, strength,
  });
  const tb = tubes[tubes.length - 1];
  tb.mouth = { x: tb.pts[0].x, z: tb.pts[0].z };
}
function tubesUpdate(dt) {
  for (let ti = tubes.length - 1; ti >= 0; ti--) {
    const tb = tubes[ti];
    tb.life += dt;
    let bAvg = 0;
    for (const p of tb.pts) {
      const k = cellIdx(p.x, p.z);
      let gx = (eta[k + 1] - eta[k - 1]) * 0.5 * IDX, gz = (eta[k + N] - eta[k - N]) * 0.5 * IDX;
      let gl = Math.sqrt(gx * gx + gz * gz);
      // travel direction: half straight-downwave (+z), half local downhill across the face
      let dx = 0, dz = 1;
      if (gl > 0.03) { dx += -gx / gl * 0.6; dz += -gz / gl * 0.6; }
      const dl = Math.hypot(dx, dz); dx /= dl; dz /= dl;
      const c = Math.sqrt(G0 * Math.max(0.6, D[k] + Math.max(0, eta[k]))) * 1.05;
      p.x += dx * c * dt; p.z += dz * c * dt;
      bAvg += brk[k];
    }
    bAvg /= tb.pts.length;
    const target = tb.strength * clamp(bAvg + 0.4, 0.55, 1.3) * tb.rMax;
    tb.r += (Math.max(0, target) - tb.r) * dt * 1.3;
    if (bAvg < 0.45) tb.r -= dt * 2.5;
    // die when a spine washes into the inside shelf
    let zAvg = 0; for (const p of tb.pts) zAvg += p.z; zAvg /= tb.pts.length;
    if (zAvg > Z_SHORE - 260) tb.r -= dt * 4;
    tb.mouth = tb.pts[0];
    if (tb.life > tb.maxLife || tb.r < 4) tubes.splice(ti, 1);
  }
}
function tubeTest(x, z) { // returns {inTube, cover, tb, d}
  let bestD = 1e9, bestTb = null;
  for (const tb of tubes) {
    for (let s = 0; s < tb.pts.length - 1; s++) {
      const a = tb.pts[s], b = tb.pts[s + 1];
      const abx = b.x - a.x, abz = b.z - a.z;
      const len2 = abx * abx + abz * abz + 1e-6;
      let t = ((x - a.x) * abx + (z - a.z) * abz) / len2; t = clamp(t, 0, 1);
      const px = a.x + abx * t, pz = a.z + abz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) { bestD = d; bestTb = tb; }
    }
  }
  if (!bestTb) return { inTube: false, cover: false, tb: null, d: 1e9 };
  return { inTube: bestD < bestTb.r * 0.88, cover: bestD < bestTb.r * 2.6, tb: bestTb, d: bestD };
}

/* ============================ 9. rider =============================== */
const rider = {
  x: 0, z: 20, vx: 0, vz: 0, y: 0, vy: 0, heading: Math.PI / 2, vdir: Math.PI / 2,
  mode: 'paddle', engaged: false, rail: 0, spin: 0, tumble: 0,
  duck: 0, diveOff: 0, paddleT: 0, breath: 1, slowT: 0,
  rideT: 0, rideScore: 0, rideWaveH: 0, flatT: 0, slowWatch: 0, wipeoutT: 0,
  airT: 0, airCleared: false, heldT: 0, spinV: 0,
};
const input = { up: 0, dn: 0, lf: 0, rt: 0, trick: 0, duck: 0, boost: 0 };
// keyboard/touch raw state, merged into `input` each riderStep (touch keeps its own so
// a stray key never sticks and a lifted finger never holds a phantom input)
const rawK = { up: 0, dn: 0, lf: 0, rt: 0, duck: 0, boost: 0 };
const tg = { up: 0, dn: 0, x: 0, boost: 0, go: 0, active: false, id: -1 };
const MOBILE = (typeof matchMedia === 'function') && matchMedia('(pointer: coarse)').matches;
function mergeTouch() {
  input.up = rawK.up || tg.up || tg.go;   // stick forward OR GO = paddle / drive down the face
  input.dn = rawK.dn || tg.dn;
  input.duck = rawK.duck || tg.dn;      // stick down = duck-dive while paddling
  input.boost = rawK.boost || tg.boost;
}
let steerSm = 0;
const mouseSteer = { v: 0, at: -9999 };

let trickFeed = [];
function banner(txt, cls) { trickFeed.push({ txt, cls: cls || '', t: 3 }); if (trickFeed.length > 5) trickFeed.shift(); }
let combo = { n: 0, last: -99 };
function score(ev, pts) {
  if (!rider.engaged && rider.mode !== 'ride' && rider.mode !== 'tube') return;
  const now = simT;
  combo.n = (now - combo.last < 8) ? combo.n + 1 : 1;
  combo.last = now;
  const mult = 1 + combo.n * 0.25;
  const p = Math.round(pts * mult);
  rider.rideScore += p; session.riding += p;
  if (!HEADLESS) showEvent(ev + ' +' + p);
}
const session = { riding: 0, total: 0, best: (HEADLESS ? 0 : (parseInt(localStorage.getItem('lipline-best') || '0', 10) || 0)), waves: 0, tubes: 0, tubeSpawns: 0 };

function riderReset() {
  rider.x = clamp(swell.peakX * 0.4, -350, 350); rider.z = 430;
  rider.vx = 0; rider.vz = 0; rider.heading = Math.PI / 2; rider.vdir = Math.PI / 2;
  rider.mode = 'paddle'; rider.engaged = false; rider.diveOff = 0; rider.duck = 0;
  rider.breath = 1; rider.rideT = 0; rider.flatT = 0; rider.slowWatch = 0;
  rider.y = 0; rider.vy = 0; rider.spin = 0; rider.tumble = 0;
  combo.n = 0; combo.last = -99;
}
function beginRide(waveH, wedge) {
  rider.mode = 'ride'; rider.engaged = true; rider.rideT = 0; rider.rideScore = 0;
  rider.rideWaveH = waveH; session.waves++;
  score('DROP IN', Math.round(30 + waveH * 18));
  if (wedge) score('WEDGE CAUGHT', 180);
  else if (waveH > 2.6) score('BIG WAVE', 120);
  audio.thud(clamp(waveH / 3, 0.2, 1));
  post.flash = 0.3; audio.whoosh(0.55, 1500);
}
function endRide(reason) {
  if (rider.rideScore > 0) {
    session.total += rider.rideScore;
    if (!HEADLESS) showRideSummary(rider.rideScore, reason);
    if (session.total > session.best) { session.best = session.total; if (!HEADLESS) localStorage.setItem('lipline-best', String(session.best)); }
  }
  rider.engaged = false; rider.rideScore = 0;
  if (rider.mode !== 'wipeout') rider.mode = 'paddle';
  // never strand the rider inside the impact zone/beach: auto-return to the lineup
  const dOut = smp(D, rider.x, rider.z);
  if (dOut < 22 || rider.z > Z_SHORE - 320) { banner('PADDLE BACK OUT', 'good'); riderReset(); }
}
function wipeout(reason) {
  if (rider.mode === 'wipeout') return;
  rider.mode = 'wipeout'; rider.wipeoutT = 1.9; rider.spinV = (Math.random() * 2 - 1) * 6;
  combo.n = 0;
  banner('WIPEOUT — ' + reason, 'bad');
  audio.thud(1.1); camera.shake = 1;
  post.red = 1; post.flash = 0.22; post.wet = Math.max(post.wet, 0.8); audio.whoosh(1, 900);
}

let lastEtaFrame = 0;
function riderStep(dt) {
  const r = rider;
  if (r.mode !== 'paddle') boostE = Math.min(1, boostE + dt * 0.09);   // surfing the wall recharges the gauge
  const k = cellIdx(r.x, r.z);
  const eR = smp(eta, r.x, r.z);
  const dR = smp(D, r.x, r.z);
  const g = gradEta(r.x, r.z);
  const gmag = Math.hypot(g[0], g[1]);
  const fv = faceVel(r.x, r.z);
  const cu = Cu[k], cv = Cv[k];
  // orbital velocity of the wave crest (linear theory): u = eta*sqrt(g/D) along -grad
  let dnx = 0, dnz = 1;
  if (gmag > 1e-4) { dnx = -g[0] / gmag; dnz = -g[1] / gmag; }
  const orb = eR * Math.sqrt(G0 / Math.max(6, dR)) * 1.12;
  // orbital flow runs in the wave's propagation direction (shoreward +z), face-biased —
  // not straight down the local slope (that would run seaward on a back face)
  let onx = dnx * 0.45, onz = dnz * 0.45 + 1;
  const ol = Math.hypot(onx, onz); onx /= ol; onz /= ol;
  const uwx = cu + onx * orb + fv[0];
  const uwz = cv + onz * orb + fv[1];
  const envR = smp(env, r.x, r.z);
  const brkR = smp(brk, r.x, r.z);
  const foamR = smp(fmd, r.x, r.z);
  const curlR = smp(crl, r.x, r.z);
  const waveH = envR * 2.0;
  r.waveH = waveH;

  const spd = Math.hypot(r.vx, r.vz);
  const tNow = simT;

  // ---- mode handling -------------------------------------------------
  if (r.mode === 'wipeout') {
    r.wipeoutT -= dt;
    r.spin += r.spinV * dt; r.spinV *= (1 - dt * 0.8);
    // tumbler: fully coupled to water
    r.vx += (uwx * 1.25 - r.vx) * dt * 2.2; r.vz += (uwz * 1.25 - r.vz) * dt * 2.2;
    r.x += r.vx * dt; r.z += r.vz * dt;
    r.breath = clamp(r.breath - dt * (eR > 0 ? 0.18 : 0.06), 0, 1);
    if (dR < 0.25) { r.vx *= 0.9; r.vz *= 0.9; r.wipeoutT -= dt * 2.5; }
    if (r.wipeoutT <= 0) {
      endRide('wiped out');
      riderReset();
    }
    return;
  }

  // steering (analog: keyboard, touch stick, or recent mouse, smoothed)
  const kbd = (input.lf - input.rt);
  const mAct = (!HEADLESS && performance.now() - mouseSteer.at < 400) ? mouseSteer.v : 0;
  let steerT = kbd !== 0 ? kbd : mAct;
  if (kbd === 0 && tg.active) steerT = tg.x;
  steerSm += (steerT - steerSm) * clamp(dt * 7, 0, 1);
  const steer = steerSm;
  const fs = clamp(spd / 14, 0.4, 1);

  if (r.mode === 'air') {
    r.x += r.vx * dt; r.z += r.vz * dt;
    r.vy -= G0 * dt; r.y += r.vy * dt;
    r.airT += dt;
    const spinRate = (input.trick ? 9 : 3);
    r.spin += spinRate * dt;
    r.airSpin = (r.airSpin || 0) + spinRate * dt;
    const sfc = smp(eta, r.x, r.z);
    if (r.z > 0) r.airCleared = true;
    if (r.y <= sfc && tNow - lastEtaFrame > 0) {
      // landing
      const g2 = gradEta(r.x, r.z);
      const dEtaDt = (sfc - smp(etaPrev, r.x, r.z)) / Math.max(1e-3, frameDt);
      const impact = Math.abs(r.vy - dEtaDt);
      const slopeLand = Math.hypot(g2[0], g2[1]);
      r.y = sfc; r.vy = 0;
      if (r.airCleared && r.airT > 0.35) score(r.airT > 0.9 ? 'BIG AIR' : 'AIR', Math.round(20 + r.airT * 55));
      if (r.airSpin > 5.5) score('FULL ROTATION', 30);
      r.airSpin = 0;
      if (impact > 26 || (slopeLand > 1.3 && r.airCleared)) {
        wipeout('bad landing');
      } else {
        r.mode = r.engaged ? 'ride' : 'paddle'; r.spin = 0;
      }
      if (impact > 8) camera.shake = clamp(impact / 30, 0.15, 0.8);
      r.airT = 0; r.airCleared = false;
    }
    return;
  }

  // duck / dive
  if (r.mode === 'paddle' || r.mode === 'ride') {
    if (input.duck && dR > 4 && dR < 50 && r.mode === 'paddle') {
      r.duck = Math.min(1, r.duck + dt * 1.8);
    } else if (!input.duck) {
      r.duck = Math.max(0, r.duck - dt * 1.2);
    }
  }
  r.diveOff = -9.3 * r.duck;   // dive ~9 m under the swell surface

  if (r.mode === 'paddle') {
    // heading + paddle thrust
    r.heading += steer * 2.2 * dt * clamp(spd / 5 + 0.4, 0.4, 1);
    if (input.dn) r.heading += 0;
    const thrust = (input.up ? 9.5 : 0) + (input.boost && input.up && boostE > 0.02 ? 3.5 : 0);
    if (input.boost && input.up && boostE > 0.02) boostE = Math.max(0, boostE - dt * 0.16);
    else boostE = Math.min(1, boostE + dt * (r.mode === 'ride' || r.mode === 'tube' ? 0.11 : 0.045));
    r.paddleT += dt * (input.up ? 5.5 : 1.2);
    r.vx += Math.cos(r.heading) * thrust * dt; r.vz += Math.sin(r.heading) * thrust * dt;
    // mild slope pull (floating); a free body is carried by the crest it sits on
    const crestGate = sstep(0.3, 0.75, eR / Math.max(3, envR + 0.2));
    r.vx += -G0 * g[0] * 0.42 * dt; r.vz += -G0 * g[1] * 0.42 * dt;
    const cp = 0.55 + crestGate * 1.45;
    r.vx += (uwx - r.vx) * dt * cp; r.vz += (uwz - r.vz) * dt * cp;
    // quadratic drag
    const dvx = r.vx - uwx, dvz = r.vz - uwz, ds = Math.hypot(dvx, dvz);
    const kq = r.duck > 0.5 ? 0.16 : 0.30;
    r.vx -= kq * ds * dvx * dt; r.vz -= kq * ds * dvz * dt;
    r.vdir = Math.atan2(r.vz, r.vx);

    // engagement: the wave overtakes us on its shoulder (shoaling water, steep face)
    const cw = Math.sqrt(G0 * Math.max(0.5, dR + Math.max(0, eR))); // local celerity
    const crestOver = eR > 0.55 * Math.max(4, envR) && eR > 3.0;
    if (r.duck < 0.4 && dR < 45 && gmag > 0.05 && crestOver && dnz > -0.35 && (cw > spd * 0.75 + 4 || spd > 9 || (dR < 34 && eR > 0.85 * Math.max(4, envR)))) {
      const wedge = (envR > 11 && Math.abs(g[0]) > gmag * 0.55);
      r.vz = Math.max(r.vz, Math.min(cw * 0.55, 14)); r.vx += dnx * 4;  // you catch the wave moving with it
      r.vdir = Math.atan2(Math.max(0.6, dnz), dnx * 0.7); r.heading = r.vdir;  // drop line faces the beach
      beginRide(waveH, wedge);
      return;
    }

    // held down by a breaking lip (only if we're not planing)
    if (r.duck < 0.6 && spd < 9 && brkR > 1.05 && crestOver) {
      r.heldT += dt * brkR;
      if (r.heldT > 1.15) { wipeout('held down'); r.heldT = 0; return; }
    } else r.heldT = Math.max(0, r.heldT - dt * 0.8);
    // stuck in the shallows inside (can't paddle out through foam): auto-return to lineup
    if (dR < 9 && spd < 2.5) { r.flatT += dt; if (r.flatT > 5) { banner('PADDLE BACK OUT', 'good'); riderReset(); return; } }
    else r.flatT = 0;
    if (r.duck > 0.6 && brkR > 1.0) { r.vz += dt * 5 * dnz; r.vx += dt * 5 * dnx; } // pushed through
  } else if (r.mode === 'ride' || r.mode === 'tube') {
    // ---- the physics core: gravity along the free surface ----
    const slopeK = 1.0;
    r.vx += -G0 * g[0] * slopeK * dt;
    r.vz += -G0 * g[1] * slopeK * dt;
    const dvx = r.vx - uwx, dvz = r.vz - uwz, ds = Math.hypot(dvx, dvz);
    const Cd = ds > 22 ? 0.012 : 0.10;     // planing -> skin drag collapses
    r.vx -= Cd * ds * dvx * dt; r.vz -= Cd * ds * dvz * dt;
    // the crest grips you: orbital flow carries a lagging rider with the wave
    const cg2 = sstep(0.3, 0.7, Math.max(0, eR) / Math.max(0.4, envR));
    const grip = dt * (0.35 + cg2 * 1.05);
    r.vx += Math.max(0, uwx - r.vx) * grip;
    r.vz += Math.max(0, uwz - r.vz) * grip;
    // current transport
    r.vx += (cu - 0) * dt * 0.12; r.vz += (cv - 0) * dt * 0.12;

    // brake/tuck is now steering: S runs the board back UP the face (gravity brakes you)
    // steering: A/D carve, W commits down the fall line, S climbs back toward the lip
    r.vdir = Math.atan2(r.vz, r.vx);
    let downhill = Math.atan2(dnz, dnx);
    let da = ((downhill - r.heading) + Math.PI * 3) % TAU - Math.PI;
    const angTo = (tgt) => ((tgt - r.heading + Math.PI * 3) % TAU - Math.PI);
    r.heading += steer * 2.6 * fs * dt;
    if (input.up) {
      r.heading += clamp(angTo(downhill), -1.2, 1.2) * 2.3 * fs * dt;        // push forward, drop in
      const pa = angTo(downhill);
      if (Math.abs(pa) < 0.6) { const sv0 = Math.hypot(r.vx, r.vz); r.vx += (r.vx / sv0) * 2.6 * dt; r.vz += (r.vz / sv0) * 2.6 * dt; }  // pump
    } else if (input.dn) {
      r.heading += clamp(angTo(downhill + Math.PI), -1.2, 1.2) * 2.3 * fs * dt;   // run back up the face
    } else if (Math.abs(steer) < 0.02) {
      r.heading += da * dt * 0.55; // neutral: trims along the fall line
    }
    // carve: velocity eases toward heading (forces still shape the path)
    const va = ((r.heading - r.vdir) + Math.PI * 3) % TAU - Math.PI;
    r.vdir += clamp(va, -1, 1) * 3.4 * fs * dt;
    const sv = Math.hypot(r.vx, r.vz);
    const wvx = Math.cos(r.vdir) * sv, wvz = Math.sin(r.vdir) * sv;
    r.vx += (wvx - r.vx) * clamp(dt * 2.4, 0, 1); r.vz += (wvz - r.vz) * clamp(dt * 2.4, 0, 1);
    r.rail = lerp(r.rail, clamp(-va * 1.6 - steer * 0.5, -1, 1), dt * 6);
    if (Math.abs(r.rail) > 0.55 && sv > 20 && Math.random() < dt * 22) spawnSpray(r.x, r.z, 3);
    r.lipNear = smp(brk, r.x + dnx * 45, r.z + dnz * 45) > 0.85 && eR > 0.5 * Math.max(3, envR) && sv > 18;

    r.x += r.vx * dt; r.z += r.vz * dt;
    r.rideT += dt;

    // surface tracking + vertical velocity
    const dEtaDt = (eR - smp(etaPrev, r.x, r.z)) / Math.max(1e-3, frameDt);
    r.y = eR; r.vy = dEtaDt + (r.vx * g[0] + r.vz * g[1]);

    // tube / cover status
    const tt = tubeTest(r.x, r.z);
    const wasTube = r.mode === 'tube';
    r.mode = (tt.inTube && tt.tb && tt.tb.r > 4.5) ? 'tube' : 'ride';
    r.tubeD = tt.d; r.tubeCover = tt.cover; r.curTube = tt.tb;
    if (r.mode === 'tube') {
      if (!wasTube) { audio.whoosh(0.8, 320); post.flash = 0.12; }
      session.tubes += wasTube ? 0 : 1;
      score('IN THE TUBE', 30);
      r.breath = clamp(r.breath - dt * 0.10, 0, 1);
      camera.slowmo = Math.max(camera.slowmo, 0.6);
    } else if (wasTube) {
      score('ESCAPED', 60);
    }

    // sections
    const along = g[0] * Math.cos(r.vdir) + g[1] * Math.sin(r.vdir);
    r.secT = (r.secT || 0) + dt;
    if (r.secT > 1.6) {
      if (sv > 40 && along < -0.22) { score('RAMP SECTION', 25); r.secT = 0; }
      else if (r.mode !== 'tube' && r.tubeCover && tt.tb && tt.tb.r > 5 && sv > 30) { score('CLOSE CALL', 20); r.secT = 0; }
      else if (sv > 26 && foamR > 0.3) { score('FAST', 12); r.secT = 1.1; }
    }
    if (brkR > 0.8 && tt.cover) r.breath = clamp(r.breath - dt * 0.2, 0, 1);
    else r.breath = clamp(r.breath + dt * 0.25, 0, 1);

    // air off the ramp: only a genuine high-speed lip hit — not merely riding a steep face
    if (r.mode !== 'tube' && r.vy > 26 && sv > 28 && eR > 0.6 * Math.max(3, envR) && brkR < 1.1) {
      r.mode = 'air'; r.airT = 0; r.airCleared = false; r.airSpin = 0; r.vy = Math.min(21, r.vy * 0.62);
      return;
    }
    // trick (E)
    if (input.trick && !r.trickCool) {
      r.trickCool = 0.6;
      const lipFront = smp(brk, r.x + dnx * 20, r.z + dnz * 20);
      if (eR > 0.55 * envR && lipFront > 0.8 && sv > 18) {
        r.mode = 'air'; r.airT = 0; r.airCleared = false; r.airSpin = 0;
        r.vy = 15 + clamp(sv / 4, 0, 8);
        r.vx += Math.cos(r.vdir) * 8; r.vz += Math.sin(r.vdir) * 8;
        return;
      } else if (gmag > 0.05 && sv > 12) {
        // slash / hang turn
        r.vdir += (steer >= 0 ? 1 : -1) * 1.5;
        const sv2 = Math.hypot(r.vx, r.vz) * 0.88;
        r.vx = Math.cos(r.vdir) * sv2; r.vz = Math.sin(r.vdir) * sv2;
        score('SLASH', 12); camera.shake = Math.max(camera.shake, 0.2);
        spawnSpray(r.x, r.z, 14);
      }
    }
    r.trickCool = Math.max(0, (r.trickCool || 0) - dt);
    input.trick = 0;

    // buried by the lip
    if (foamR > 0.65 && brkR > 1.5 && curlR > 0.25 && sv < 9) { wipeout('buried'); return; }
    // sand
    if (dR < 0.6) {
      if (sv > 22) { wipeout('dropped on the sand'); return; }
      score('WASHED UP', 6);
      endRide('finished'); riderReset(); return;
    }
    // dying out
    if (sv < 6) r.slowWatch += dt; else r.slowWatch = 0;
    if (r.slowWatch > 2.4) { endRide('finished'); }
  }
  if (r.mode === 'paddle') { r.x += r.vx * dt; r.z += r.vz * dt; r.y = eR * (1 - r.duck) + r.diveOff; }
  // domain walls
  r.x = clamp(r.x, -L2 + 3, L2 - 3); r.z = clamp(r.z, -L2 + 3, L2 - 2);
}

/* ============================ 10. three.js =========================== */
let renderer, scene, camera3, clock;
let texA, texB, aArr, bArr;
let seaFar, seaNear, sandMesh, skyMesh, riderGrp, boardMesh, headMesh;
let seaU = null;
let ringMeshes = [];
let camPos, camLook, camState = { x: 0, y: 3, z: -8 };
let camera = { shake: 0, slowmo: 0, fov: 62 };
let introT = 0;   // cinematic opening pan (seconds left)
let boostE = 1;   // sprint gauge (HUD shows it as BOOST segments)
let camLineSign = 1;  // which way down the wave line the cam looks (persists through slow rides)
let simT0 = 0;    // sim clock offset: the heat timer shows ride time, not warm-up time
let frameDt = 1 / 60;
const sunDir = [-0.34, 0.50, 0.66];   // high-ish W sun — bright arcade day, glitter on the shoulder
{ const l = Math.hypot(...sunDir); sunDir[0] /= l; sunDir[1] /= l; sunDir[2] /= l; }

const SEA_VS = `
precision highp float;
uniform sampler2D uA; uniform sampler2D uB;
uniform vec2 uOrigin; uniform float uScale; uniform float uBias; uniform float uDx; uniform float uTex;
uniform float uT;
varying vec3 vW; varying vec3 vN; varying float vEta; varying float vBrk; varying float vFoam; varying float vD; varying float vCurl;
float chop(vec2 q, float damp){
  float c = 0.0;
  c += sin(dot(q, vec2( 0.30, 0.37)) + uT * 1.1) * 0.10;
  c += sin(dot(q, vec2(-0.44, 0.21)) + uT * 1.5) * 0.07;
  c += sin(dot(q, vec2( 0.66,-0.56)) + uT * 2.0) * 0.045;
  c += sin(dot(q, vec2(-0.18,-0.85)) + uT * 1.7) * 0.05;
  return c * damp;
}
vec2 chopGrad(vec2 q, float damp){
  vec2 g = vec2(0.0);
  g += vec2( 0.30, 0.37) * cos(dot(q, vec2( 0.30, 0.37)) + uT * 1.1) * 0.10;
  g += vec2(-0.44, 0.21) * cos(dot(q, vec2(-0.44, 0.21)) + uT * 1.5) * 0.07;
  g += vec2( 0.66,-0.56) * cos(dot(q, vec2( 0.66,-0.56)) + uT * 2.0) * 0.045;
  g += vec2(-0.18,-0.85) * cos(dot(q, vec2(-0.18,-0.85)) + uT * 1.7) * 0.05;
  return g * damp;
}
// Catmull-Rom weights + derivative (uniform, cardinal)
void crw(float s, out vec4 h, out vec4 d){
  float s2 = s * s, s3 = s2 * s;
  h = 0.5 * vec4(-s3 + 2.0*s2 - s, 3.0*s3 - 5.0*s2 + 2.0, -3.0*s3 + 4.0*s2 + s, s3 - s2);
  d = 0.5 * vec4(-3.0*s2 + 4.0*s - 1.0, 9.0*s2 - 10.0*s, -9.0*s2 + 8.0*s + 1.0, 3.0*s2 - 2.0*s);
}
vec4 rowA(vec2 n){  // eta at node n, columns n.x-1 .. n.x+2
  return vec4(
    texture2D(uA, (n + vec2(-0.5, 0.5)) * uTex).r,
    texture2D(uA, (n + vec2( 0.5, 0.5)) * uTex).r,
    texture2D(uA, (n + vec2( 1.5, 0.5)) * uTex).r,
    texture2D(uA, (n + vec2( 2.5, 0.5)) * uTex).r);
}
void main(){
  // bicubic (Catmull-Rom) resampling of the physics grid: C1 surface, smooth
  // analytic gradients even where vertices land exactly on grid nodes
  vec2 pc = (vec2(position.x, position.z) - uOrigin) / uDx;
  vec2 gi = floor(pc); vec2 gf = pc - gi;
  vec4 hx, dx, hy, dy;
  crw(gf.x, hx, dx);
  crw(gf.y, hy, dy);
  mat4 M = mat4(rowA(gi + vec2(0.0, -1.0)), rowA(gi + vec2(0.0, 0.0)), rowA(gi + vec2(0.0, 1.0)), rowA(gi + vec2(0.0, 2.0)));
  // M[i][k] = eta at (gi.x+i-1, gi.y+k-1); x weights contract inside columns, y across rows
  float etaCR = dot(hx, M * hy);
  vec2 gCR = vec2(dot(dx, M * hy), dot(hx, M * dy)) / uDx;
  vec2 uv = (vec2(position.x, position.z) - uOrigin) * uScale + uBias;
  vec4 a = texture2D(uA, uv);
  vec4 b = texture2D(uB, uv);
  // bilinear fallback where the field oscillates cell-to-cell (break chaos):
  // Catmull-Rom rings into knives there — blend it out when gradients disagree
  vec2 gBI = vec2(
    texture2D(uA, uv + vec2(uTex, 0.0)).r - texture2D(uA, uv - vec2(uTex, 0.0)).r,
    texture2D(uA, uv + vec2(0.0, uTex)).r - texture2D(uA, uv - vec2(0.0, uTex)).r
  ) / (2.0 * uDx);
  float ag = dot(gCR, gBI) / (length(gCR) * length(gBI) + 1e-5);
  float lim = 1.0 - smoothstep(0.15, 0.9, ag);
  vec2 gvec = mix(gCR, gBI, lim);
  float gl2 = length(gvec);
  vec3 p = position;
  float etaV = mix(etaCR, a.r, lim);
  // thin water over dry sand sinks under the beach
  etaV -= max(0.0, 2.0 - a.g) * 1.2;
  // Stokes-ish crest sharpening on the swell top + wind chop, damped on foam/shallows
  float chopDamp = (0.4 + 0.6 * smoothstep(0.0, 20.0, a.g)) * (1.0 - min(1.0, b.r) * 0.7);
  etaV += max(0.0, etaCR) * 0.10 * smoothstep(0.10, 0.40, gl2);
  p.y = etaV + chop((modelMatrix * vec4(position, 1.0)).xz, chopDamp);
  // lip curl: crest vertices pitch forward + pocket scoops
  float over = smoothstep(3.0, 15.0, a.r) * min(1.0, b.g);
  if (gl2 > 1e-4) {
    vec2 down = -gvec / gl2;
    p.xz += down * b.g * 6.0 * over;
    p.y   -= b.g * 1.6 * over;
  }
  vec2 wq2 = (modelMatrix * vec4(position, 1.0)).xz;
  vec2 cg = chopGrad(wq2, chopDamp);
  vN = normalize(vec3(-(gvec.x + cg.x), 1.0, -(gvec.y + cg.y)));
  vW = (modelMatrix * vec4(p, 1.0)).xyz;
  vEta = a.r; vBrk = a.b; vFoam = b.r; vD = a.g; vCurl = b.g;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

// Shared atmosphere: same sky (with clouds) painted by the dome AND mirrored in the water
const SKY_GLSL = `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm2(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(3.1, -1.7); a *= 0.5; } return s; }
vec3 skyCol(vec3 d){
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 zen = vec3(0.07, 0.36, 0.78);
  vec3 hor = vec3(0.72, 0.87, 0.98);
  vec3 c = mix(hor, zen, pow(h, 0.72));
  float sd = max(dot(d, uSun), 0.0);
  c += vec3(1.0, 0.96, 0.84) * pow(sd, 9000.0) * 5.0;                  // crisp sun disc
  c += vec3(1.0, 0.92, 0.72) * pow(sd, 40.0) * 0.30;                   // tight halo
  c += vec3(1.0, 0.82, 0.58) * pow(sd, 6.0) * 0.14 * smoothstep(-0.1, 0.35, d.y);
  if (d.y > 0.012) {
    vec2 p = d.xz / (d.y + 0.22) * 0.22 + vec2(uT * 0.0035, uT * 0.0018);
    float w = fbm2(p * 1.15 + fbm2(p * 2.4 + vec2(uT * 0.008, 0.0)) * 0.6);
    float cl = smoothstep(0.44, 0.58, w);                              // fat cumulus, crisp edges
    cl = max(cl, 0.5 * exp(-max(d.y, 0.0) * 9.0) * smoothstep(0.35, 0.6, vnoise(d.xz * 4.0 + vec2(uT * 0.002, 0.0))));  // cumulus belt on the horizon
    cl = max(cl, 0.45 * smoothstep(0.5, 0.64, fbm2(p * 3.8 + vec2(uT * 0.005, 0.01))) * exp(-max(d.y, 0.0) * 5.0));     // high wisps
    vec3 cc = mix(vec3(0.70, 0.80, 0.93), vec3(1.0), smoothstep(0.55, 0.74, w));   // blue-base shadow, white tops
    cc += vec3(1.0, 0.86, 0.62) * pow(sd, 4.0) * 0.35 * cl;
    c = mix(c, cc, cl * 0.9 * smoothstep(0.004, 0.10, d.y));
  }
  return c;
}`;

const SEA_FS = `
precision highp float;
varying vec3 vW; varying vec3 vN; varying float vEta; varying float vBrk; varying float vFoam; varying float vD; varying float vCurl;
uniform vec3 uSun; uniform vec3 uCamPos; uniform float uFogD; uniform vec3 uFogCol; uniform float uT;
${SKY_GLSL}
void main(){
  vec3 n = normalize(vN);
  float dist = length(uCamPos - vW);
  // wind-ripple micro detail: two crossed advected wavelets, faded with distance
  vec2 wp = vW.xz * 0.85 + vec2(uT * 0.45, uT * 0.28);
  float r1 = sin(wp.x * 2.3 + sin(wp.y * 0.8 + uT * 1.1) * 1.5);
  float r2 = sin(wp.y * 2.9 + sin(wp.x * 1.05 - uT * 0.9) * 1.7);
  float det = 0.016 * exp(-dist * 0.0028);
  n = normalize(n + vec3(r1, 0.0, r2) * det);
  vec3 Vd = normalize(uCamPos - vW);
  vec3 R = reflect(-Vd, n);
  vec3 sky = skyCol(R);
  float fres = pow(1.0 - max(dot(Vd, n), 0.0), 6.0);
  // vivid arcade palette: deep ocean blue → turquoise shelf → emerald wall
  vec3 deep = vec3(0.04, 0.27, 0.52);
  vec3 shelf = vec3(0.06, 0.46, 0.53);
  vec3 emerald = vec3(0.07, 0.63, 0.54);
  vec3 sandTint = vec3(0.72, 0.62, 0.40);
  vec3 body = mix(mix(sandTint, shelf, smoothstep(0.8, 6.0, vD)), deep, smoothstep(8.0, 34.0, vD));
  body = mix(body, emerald, smoothstep(4.0, 22.0, vEta) * 0.55);                       // the wall greens up
  body = mix(body, vec3(0.22, 0.78, 0.60), smoothstep(10.0, 30.0, vEta) * 0.42);      // sun-bleached crest tops
  vec3 col = mix(body, sky, clamp(0.06 + fres * 0.34, 0.0, 0.34));                     // restrained mirror: color rules
  // sun glitter: blocky dashes that wink on the shoulder (pixel-art sparkle)
  vec2 gp = floor(vW.xz * 0.5);
  float gh = h21(gp + floor(vec2(uT * 1.6, uT * 0.9)) * 0.31);
  // jitter the reflection per cell so a sparkle field appears on the mid-distance shoulders,
  // never as a tile carpet in the near field
  vec2 jt = (vec2(h21(gp), h21(gp + 7.7)) - 0.5) * (0.05 + 0.22 * smoothstep(60.0, 420.0, dist));
  vec3 Rb = normalize(R + vec3(jt.x, 0.0, jt.y) * 0.55);
  float glint = pow(max(dot(Rb, uSun), 0.0), 80.0) * step(0.84, gh) * smoothstep(45.0, 160.0, dist);
  col += vec3(0.85, 0.93, 1.0) * glint * 0.5 * (1.0 - clamp(vFoam + max(0.0, vBrk - 0.8) * 0.8, 0.0, 1.0)) * smoothstep(-2.0, 4.0, vEta);
  col += vec3(1.0, 0.97, 0.85) * pow(max(dot(R, uSun), 0.0), 900.0) * mix(0.2, 1.0, step(0.72, gh)) * 2.6 * smoothstep(1.0, 6.0, dist);
  col += vec3(1.0, 0.86, 0.62) * pow(max(dot(R, uSun), 0.0), 6.0) * 0.10;              // broad sheen
  // translucent lip: glowing green throat + golden thin spots, backlit
  float thin = clamp(vCurl * 1.4 + max(0.0, vBrk - 0.6) * 0.9, 0.0, 1.0);
  float sss = pow(max(0.0, dot(-Vd, uSun)), 2.5) * thin * smoothstep(3.0, 14.0, vEta);
  col += vec3(0.22, 0.95, 0.62) * sss * 0.50;
  col += vec3(1.0, 0.9, 0.58) * sss * vCurl * 0.35;
  // white water: chunky boiling cells, hard edges, blue-shadowed bellies
  float boil = floor(uT * 2.0);
  float nb = h21(floor(vW.xz * 0.28) + vec2(boil * 0.37, -boil * 0.53));
  float edge = smoothstep(3.5, 0.8, vD) * (1.0 - smoothstep(0.15, 0.0, vD));
  float charge = vFoam + max(0.0, vBrk - 0.72) * 0.7 * smoothstep(1.5, 9.0, vEta) + edge * 0.75;
  float fm = step(0.62, charge + (nb - 0.5) * 0.9);                      // cell mask — flips as it boils
  float foam = clamp(mix(smoothstep(0.30, 0.80, charge), fm, 0.6), 0.0, 1.0) * step(0.45, charge);
  vec3 foamCol = mix(vec3(0.78, 0.88, 0.98), vec3(0.985, 0.995, 1.0), nb);   // white caps, blue-shadow bellies
  col = mix(col, foamCol, foam * 0.94);
  col += vec3(0.25, 0.85, 0.7) * smoothstep(0.5, 0.95, charge) * 0.10;  // faint green haze under the froth
  // steep faces: aeration + shadowed underside glow
  float steep = 1.0 - n.y;
  col = mix(col, vec3(0.9, 0.94, 0.97), smoothstep(0.22, 0.5, steep) * 0.35 * smoothstep(0.9, 1.3, vBrk));
  if (n.y < 0.02) col = mix(col, vec3(0.02, 0.09, 0.11), 0.7); // underside of the lip
  // shoreline
  col = mix(col, vec3(0.86, 0.80, 0.66), smoothstep(2.2, 0.0, vD - max(vEta, 0.0)) * 0.4);
  // far swell ridges must read DEEP BLUE against the sky, not a pale mirror
  col = mix(col, vec3(0.045, 0.24, 0.47), smoothstep(400.0, 1800.0, dist) * 0.72);
  // fog
  float f = 1.0 - exp(-dist * dist * uFogD * uFogD);
  col = mix(col, uFogCol, f);
  gl_FragColor = vec4(col, 1.0);
}`;

const SKY_VS = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FS = `precision highp float; varying vec3 vDir; uniform vec3 uSun; uniform float uT;
${SKY_GLSL}
void main(){ gl_FragColor = vec4(skyCol(normalize(vDir)), 1.0); }`;

let P; // particle system
function buildParticles() {
  const M = 1400;
  P = { M, i: 0,
    px: new Float32Array(M), py: new Float32Array(M), pz: new Float32Array(M),
    vx: new Float32Array(M), vy: new Float32Array(M), vz: new Float32Array(M),
    life: new Float32Array(M), size: new Float32Array(M), kind: new Uint8Array(M),
    geom: null, posArr: new Float32Array(M * 3), szArr: new Float32Array(M), colArr: new Float32Array(M * 3) };
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(P.posArr, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(P.szArr, 1));
  geom.setAttribute('aColor', new THREE.BufferAttribute(P.colArr, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPix: { value: 700 } },
    vertexShader: `attribute float aSize; attribute vec3 aColor; varying vec3 vC; varying float vFade;
      void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position,1.0);
      float d = -mv.z;
      gl_PointSize = min(26.0, aSize * 620.0 / max(1.0, d));
      vFade = smoothstep(14.0, 55.0, d) * smoothstep(1050.0, 780.0, d);
      gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vFade;
      void main(){ vec2 uv = gl_PointCoord - 0.5; float d = dot(uv,uv);
      float a = smoothstep(0.25, 0.02, d) * vFade; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }`,
  });
  const pts = new THREE.Points(geom, mat);
  pts.frustumCulled = false;
  P.mesh = pts; scene.add(pts); P.geom = geom;
}
function spawnParticle(x, y, z, vx, vy, vz, size, kind, life) {
  const i = P.i = (P.i + 1) % P.M;
  P.px[i] = x; P.py[i] = y; P.pz[i] = z;
  P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
  P.size[i] = size; P.kind[i] = kind; P.life[i] = life;
}
function spawnSpray(x, z, n) {
  for (let k = 0; k < n; k++) {
    const e = smp(eta, x, z);
    spawnParticle(x + (Math.random() - 0.5) * 7, e + 1.2, z + (Math.random() - 0.5) * 7,
      (Math.random() - 0.5) * 10, 9 + Math.random() * 9, (Math.random() - 0.5) * 10, 0.4 + Math.random() * 0.5, 0, 1.2 + Math.random() * 1.1);
  }
}
function particleSpawnFromWaves(dt) {
  const rx = rider.x, rz = rider.z;
  let budget = 16;
  for (let j = 2; j < N - 2 && budget > 0; j += 2) {
    for (let i = 2; i < N - 2 && budget > 0; i += 2) {
      const k = i + j * N;
      if (brk[k] > 0.9 && crest[k] > 0.4) {
        const x = WORLD0 + i * DX, z = WORLD0 + j * DX;
        const d = Math.hypot(x - rx, z - rz);
        if (d < 500 && Math.random() < (brk[k] - 0.8) * 0.08 * (300 / (90 + d)) * budget * dt * 2) {
          const g = gradEta(x, z), gl = Math.hypot(g[0], g[1]) + 1e-5;
          spawnParticle(x, eta[k] + 1.2, z,
            -g[0] / gl * (2 + Math.random() * 6) + (Math.random() - 0.5) * 5,
            5 + Math.random() * 9 * brk[k],
            -g[1] / gl * (2 + Math.random() * 6) + (Math.random() - 0.5) * 5,
            0.25 + Math.random() * 0.4, 0, 1.4 + Math.random() * 1.2);
          budget -= 3;
        }
      }
    }
  }
  // rider wake spray
  const spd = Math.hypot(rider.vx, rider.vz);
  if (spd > 18 && Math.random() < dt * 30) {
    const a = Math.atan2(rider.vz, rider.vx);
    spawnParticle(rider.x - Math.cos(a) * 3, rider.y + 0.4, rider.z - Math.sin(a) * 3,
      (Math.random() - 0.5) * 5, 3.5 + Math.random() * 5, (Math.random() - 0.5) * 5, 0.4, 0, 0.7);
  }
}
function particleUpdate(dt) {
  for (let i = 0; i < P.M; i++) {
    if (P.life[i] <= 0) { P.szArr[i] = 0; continue; }
    P.life[i] -= dt;
    P.vy[i] -= G0 * dt;
    P.vx[i] *= (1 - dt * 0.6); P.vz[i] *= (1 - dt * 0.6);
    P.px[i] += P.vx[i] * dt; P.py[i] += P.vy[i] * dt; P.pz[i] += P.vz[i] * dt;
    const e = smp(eta, P.px[i], P.pz[i]);
    if (P.py[i] < e) { P.py[i] = e; P.vy[i] = Math.abs(P.vy[i]) * 0.25; P.life[i] -= dt * 2; }
    const idx = i * 3;
    P.posArr[idx] = P.px[i]; P.posArr[idx + 1] = P.py[i]; P.posArr[idx + 2] = P.pz[i];
    const lf = clamp(P.life[i], 0, 1);
    P.szArr[i] = P.size[i] * (0.6 + 0.4 * lf);
    if (P.kind[i] === 0) {
      P.colArr[idx] = 0.92; P.colArr[idx + 1] = 0.96; P.colArr[idx + 2] = 0.98;
    }
  }
  P.geom.attributes.position.needsUpdate = true;
  P.geom.attributes.aSize.needsUpdate = true;
  P.geom.attributes.aColor.needsUpdate = true;
}

/* ---- rider mesh: a cartoon bodyboarder — toon shading, ink outlines, a face ---- */
let armLG, armRG, legLG, legRG, headGrp, eyeLg, eyeRg, pupL, pupR;
let toonGrad = null;
function toonMat(color) {
  if (!toonGrad) {
    toonGrad = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 168, 168, 168, 255, 220, 220, 220, 255, 255, 255, 255, 255]), 4, 1, THREE.RGBAFormat);
    toonGrad.magFilter = toonGrad.minFilter = THREE.NearestFilter;
    toonGrad.needsUpdate = true;
  }
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGrad });
}
function addOutlines(root) {   // inverted-hull ink outline on every solid part
  const mat = new THREE.MeshBasicMaterial({ color: 0x121a26, side: THREE.BackSide });
  const list = [];
  root.traverse(o => { if (o.isMesh && !o.userData.nool) list.push(o); });
  for (const m of list) {
    const o = new THREE.Mesh(m.geometry, mat);
    o.position.copy(m.position); o.rotation.copy(m.rotation);
    o.scale.copy(m.scale).multiplyScalar(1.05);
    m.parent.add(o);
  }
}
function buildRiderMesh() {
  riderGrp = new THREE.Group();
  riderGrp.rotation.order = 'YXZ';
  const skin = toonMat(0xd8a06b);
  const suit = toonMat(0xff5a36);          // coral rash guard
  const suit2 = toonMat(0x223052);         // ink boardshorts
  const dark = toonMat(0x171d29);
  const white = toonMat(0xf2efe4);
  const hair = toonMat(0x4a3320);
  const deck = toonMat(0xffcf3f);          // sunflower deck
  const railc = toonMat(0x1b2436);         // dark rails
  const slick = toonMat(0xe8ece6);         // white PE slick
  const fin = toonMat(0x2e6fd6);           // blue swim fins

  // ---------- the board: bodyboard plan-form — wide rounded nose, rail taper, swallow tail ----------
  const mkBoardShape = () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.98);
    s.quadraticCurveTo(0.235, 0.965, 0.33, 0.66);                 // nose round
    s.bezierCurveTo(0.365, 0.42, 0.345, 0.05, 0.315, -0.3);       // rail to the waist
    s.bezierCurveTo(0.30, -0.58, 0.325, -0.82, 0.295, -0.965);    // flare into the tail wings
    s.lineTo(0.105, -0.9);
    s.quadraticCurveTo(0.045, -0.84, 0.035, -0.72);               // right lobe of the swallow notch
    s.lineTo(0, -0.685);                                          // notch apex (center)
    s.lineTo(-0.035, -0.72);
    s.quadraticCurveTo(-0.045, -0.84, -0.105, -0.9);
    s.lineTo(-0.295, -0.965);
    s.bezierCurveTo(-0.325, -0.82, -0.30, -0.58, -0.315, -0.3);
    s.bezierCurveTo(-0.345, 0.05, -0.365, 0.42, -0.33, 0.66);
    s.quadraticCurveTo(-0.235, 0.965, 0, 0.98);
    return s;
  };
  const mkBoard = (th, bv, sc) => {
    const geo = new THREE.ExtrudeGeometry(mkBoardShape(), { depth: th, bevelEnabled: true, bevelThickness: bv, bevelSize: bv * sc, bevelSegments: 3, steps: 1, curveSegments: 14 });
    geo.rotateX(Math.PI / 2);                       // shape plane → horizontal, thickness up
    geo.scale(sc, 1, sc);
    const pa = geo.attributes.position;
    for (let i = 0; i < pa.count; i++) {            // nose + tail rocker (tips UP)
      const z = pa.getZ(i);
      pa.setY(i, pa.getY(i) + (0.10 * sstep(0.5, 1.0, z) + 0.045 * sstep(0.48, 0.98, -z)));
    }
    geo.computeVertexNormals();
    return geo;
  };
  boardMesh = new THREE.Mesh(mkBoard(0.03, 0.016, 1), [deck, railc]);
  boardMesh.position.y = 0.02; boardMesh.userData.nool = true;
  const boardSlick = new THREE.Mesh(mkBoard(0.01, 0.007, 0.968), [slick, slick]);
  boardSlick.position.y = -0.016; boardSlick.userData.nool = true;
  const noseBump = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), white);
  noseBump.scale.set(1.9, 0.32, 1.7); noseBump.position.set(0, 0.068, 0.6); noseBump.userData.nool = true;
  const logo = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 14), railc);
  logo.position.set(0, 0.052, -0.05); logo.userData.nool = true;
  const boardLine = new THREE.Mesh(mkBoard(0.004, 0.002, 1.03), new THREE.MeshBasicMaterial({ color: 0x121a26 }));
  boardLine.position.y = -0.004; boardLine.userData.nool = true;   // ink under the rails: silhouette from above
  const boardGrp = new THREE.Group();
  boardGrp.add(boardLine, boardMesh, boardSlick, noseBump, logo);
  boardGrp.scale.set(0.85, 0.9, 0.92);                              // chest-length board, nose at the chin
  boardGrp.position.z = 0.04;
  riderGrp.add(boardGrp);

  // ---------- torso: pelvis → one long chest sweep → pecs → deltoids (no balloon chain) ----------
  const ellip = (mat, sx, sy, sz, x, y, z, seg = 14) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, seg, Math.max(8, seg - 2)), mat);
    m.scale.set(sx, sy, sz); m.position.set(x, y, z); riderGrp.add(m); return m;
  };
  ellip(suit2, 0.235, 0.145, 0.27, 0, 0.13, -0.22);               // hips (boardshorts)
  ellip(suit, 0.24, 0.155, 0.56, 0, 0.15, 0.14);                  // back + chest in one sweep
  ellip(suit, 0.24, 0.12, 0.18, 0, 0.185, 0.36);                  // pecs
  ellip(suit, 0.105, 0.088, 0.1, -0.175, 0.19, 0.42);             // deltoids
  ellip(suit, 0.105, 0.088, 0.1, 0.175, 0.19, 0.42);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.046, 0.13, 10), skin);
  neck.rotation.x = -0.5; neck.position.set(0, 0.235, 0.49);     // arched neck, chin up
  riderGrp.add(neck);

  // ---------- head: proportional (1:7.5), small features, sun-bleached brown hair ----------
  headGrp = new THREE.Group();
  const HX = 0, HY = 0.26, HZ = 0.55;
  headGrp.position.set(HX, HY, HZ);
  const headPart = (mesh, x, y, z) => { mesh.position.set(x - HX, y - HY, z - HZ); headGrp.add(mesh); return mesh; };
  headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 14), skin);
  headMesh.scale.set(0.96, 1.0, 1.1);
  headPart(headMesh, 0, 0.30, 0.585);
  const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.0715, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), hair);
  hairTop.rotation.x = -0.18;                                     // high hairline, wet-look
  headPart(hairTop, 0, 0.302, 0.582);
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), hair);
  hairBack.scale.set(0.95, 0.75, 0.66);
  headPart(hairBack, 0, 0.283, 0.535);
  const mkEye = (side) => {
    const g = new THREE.Group();
    g.position.set(0.028 * side, 0.303 - HY, 0.645 - HZ);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), white);
    ball.scale.set(0.85, 1.0, 0.5);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 6), dark);
    pup.position.set(0.005 * side, 0.001, 0.0105); pup.userData.nool = true;
    g.add(ball, pup);
    g.userData.pup = pup;
    return g;
  };
  eyeLg = mkEye(-1); eyeRg = mkEye(1);
  headGrp.add(eyeLg, eyeRg);
  const brow = (side) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.033, 0.006, 0.009), hair);
    b.position.set(0.029 * side, 0.326 - HY, 0.633 - HZ); b.rotation.z = -0.09 * side;
    b.userData.nool = true; headGrp.add(b);
  };
  brow(-1); brow(1);
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), skin);
  noseTip.scale.set(0.85, 0.9, 1.2);
  headPart(noseTip, 0, 0.289, 0.655);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0032, 5, 12, Math.PI * 0.85), toonMat(0x8a5a45));
  mouth.position.set(0, 0.265 - HY, 0.638 - HZ); mouth.rotation.z = Math.PI + 0.1;
  mouth.userData.nool = true; headGrp.add(mouth);
  const ear = (side) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), skin);
    e.position.set(0.066 * side, 0.293 - HY, 0.565 - HZ); e.userData.nool = true; headGrp.add(e);
  };
  ear(-1); ear(1);
  riderGrp.add(headGrp);
  pupL = eyeLg.userData.pup; pupR = eyeRg.userData.pup;

  // ---------- arms: deltoid → upper arm → elbow → forearm → hand ----------
  const mkArm = (side) => {
    const g = new THREE.Group();
    g.position.set(0.185 * side, 0.185, 0.44);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.043, 0.28, 10), suit);
    up.rotation.x = Math.PI / 2; up.position.z = 0.14;
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), suit);
    elbow.position.z = 0.28;
    const fg = new THREE.Group(); fg.position.z = 0.28;
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.029, 0.26, 10), skin);
    fore.rotation.x = Math.PI / 2; fore.position.z = 0.13;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), skin);
    hand.scale.set(0.75, 0.45, 1.5); hand.position.z = 0.3;
    fg.add(fore, hand); g.add(up, elbow, fg);
    g.userData.fg = fg;
    return g;
  };
  armLG = mkArm(-1); armRG = mkArm(1);
  riderGrp.add(armLG, armRG);

  // ---------- legs: hip → thigh (quads) → knee → calf → ankle → foot → swim FIN ----------
  const mkLeg = (side) => {
    const g = new THREE.Group();
    g.position.set(0.085 * side, 0.105, -0.36);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 0.24, 10), suit2);
    thigh.rotation.x = Math.PI / 2; thigh.position.z = -0.12;
    const quad = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.18, 10), skin);   // bare lower thigh
    quad.rotation.x = Math.PI / 2; quad.position.z = -0.31;
    const kg = new THREE.Group(); kg.position.z = -0.4;
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.044, 0.34, 10), skin);
    calf.rotation.x = Math.PI / 2; calf.position.z = -0.17;
    const ankle = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), skin);
    ankle.position.z = -0.34;
    const finPocket = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.16), dark);
    finPocket.position.set(0, -0.008, -0.42);
    const finP = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.016, 0.33), fin);
    finP.position.set(0, -0.028, -0.58); finP.rotation.x = -0.3;
    const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.05), white);
    finTip.position.set(0, -0.075, -0.72); finTip.rotation.x = -0.3; finTip.userData.nool = true;
    kg.add(calf, ankle, finPocket, finP, finTip); g.add(thigh, quad, kg);
    g.userData.kg = kg;
    return g;
  };
  legLG = mkLeg(-1); legRG = mkLeg(1);
  riderGrp.add(legLG, legRG);

  addOutlines(riderGrp);
  riderGrp.scale.setScalar(2.6);   // scaled world: keep the rider readable against 40 m walls
  scene.add(riderGrp);
}

function updateRiderMesh(dt) {
  if (!riderGrp) return;
  const r = rider;
  riderGrp.position.set(r.x, (r.mode === 'air' ? r.y : smp(eta, r.x, r.z)) + (r.diveOff || 0) * 0.9 + (r.engaged ? 0.48 : 0.4), r.z);
  if (r.mode === 'wipeout') {
    riderGrp.rotation.set(Math.sin(r.spin) * 1.2, r.spin, Math.cos(r.spin * 0.7) * 1.4);
  } else {
    const a = (r.mode === 'air') ? r.vdir : (r.engaged ? r.vdir : r.heading);
    const g = gradEta(r.x, r.z);
    const along = g[0] * Math.cos(a) + g[1] * Math.sin(a);
    const bp = clamp(-along * 0.7, -0.32, 0.32);
    riderGrp.rotation.set(bp, -a + Math.PI / 2, r.mode === 'air' ? r.spin : clamp(-r.rail, -0.9, 0.9));
    if (headGrp) headGrp.userData.bpitch = bp;   // neck arches to hold the horizon
  }
  // limbs
  const paddling = r.mode === 'paddle';
  const ph = r.paddleT;
  const sw = paddling ? 1 : 0;
  let aL, aR;
  if (paddling) {
    aL = Math.sin(ph) * 0.95 - 0.15;                 // windmill: reach over, spear in, pull under
    aR = Math.sin(ph + Math.PI) * 0.95 - 0.15;
  } else {
    // rail-hug: arms forward along the deck, fists on the nose rails
    aL = 0.25 + Math.sin(simT * 1.6) * 0.04; aR = 0.25 + Math.sin(simT * 1.6 + 2) * 0.04;
    armLG.rotation.z = 0.3; armRG.rotation.z = -0.3;
  }
  if (paddling) { armLG.rotation.z = 0.45; armRG.rotation.z = -0.45; }
  armLG.rotation.x = aL; armRG.rotation.x = aR;
  armLG.userData.fg.rotation.x = sw ? 0.42 + 0.35 * Math.sin(ph) : 0.28;
  armRG.userData.fg.rotation.x = sw ? 0.42 + 0.35 * Math.sin(ph + Math.PI) : 0.28;
  const kick = (r.engaged ? 0.22 : 0.07) + (paddling && input.up ? 0.1 : 0);
  const k1 = Math.sin(simT * 5.2) * kick, k2 = Math.sin(simT * 5.2 + Math.PI) * kick;
  legLG.rotation.x = -0.05 + k1 * 0.35; legRG.rotation.x = -0.05 + k2 * 0.35;
  legLG.userData.kg.rotation.x = 0.62 + k1 * 0.5; legRG.userData.kg.rotation.x = 0.62 + k2 * 0.5;   // knees bent, fins churning
  // ---- face: look lines, blink, wipeout googly eyes ----
  if (headGrp) {
    const bp = headGrp.userData.bpitch || 0;
    let hPitch = -0.05 - bp * 0.9, hYaw = 0;                                  // arch the neck, hold the horizon
    if (r.mode === 'tube') hPitch -= 0.18;                                     // eyes on the exit
    else if (r.mode === 'air') { hPitch -= 0.08; hYaw = Math.sin(r.spin * 0.6) * 0.4; }  // checking the rotation
    else if (r.mode === 'wipeout') hYaw = Math.sin(r.spin * 2.4) * 0.5;
    headGrp.rotation.set(hPitch, hYaw, 0);
    const blink = (simT % 4.3) < 0.11 ? 0.12 : 1;
    eyeLg.scale.y = blink; eyeRg.scale.y = blink;
    if (r.mode === 'wipeout') {                    // X_X — swimming
      pupL.position.x = -0.005 + Math.sin(r.spin * 7) * 0.005;
      pupR.position.x = 0.005 + Math.sin(r.spin * 7 + 2.1) * 0.005;
      pupL.position.y = Math.cos(r.spin * 6) * 0.004; pupR.position.y = Math.cos(r.spin * 6 + 1.4) * 0.004;
    } else {
      pupL.position.x = -0.005; pupL.position.y = 0.001;
      pupR.position.x = 0.005; pupR.position.y = 0.001;
    }
  }
}

/* ---- scene ---- */
function initThree(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MOBILE ? 1.3 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xb9d9ec, 0.00024);
  camera3 = new THREE.PerspectiveCamera(camera.fov, 1, 0.5, 6000);
  camPos = new THREE.Vector3(0, 5, -40); camLook = new THREE.Vector3();
  scene.add(new THREE.AmbientLight(0xd9cbb8, 0.5));
  const sun = new THREE.DirectionalLight(0xffdcae, 1.9);
  sun.position.set(sunDir[0], sunDir[1], sunDir[2]).multiplyScalar(100);
  scene.add(sun);

  // textures (half-float RGBA: R=eta G=depth B=break | R=foam G=curl)
  const toH = THREE.DataUtils.toHalfFloat;
  aArr = new Uint16Array(NN * 4); bArr = new Uint16Array(NN * 4);
  texA = new THREE.DataTexture(aArr, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  texB = new THREE.DataTexture(bArr, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  for (const t of [texA, texB]) {
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  }
  const uvS = IDX / N, uvB = 0.5 / N;

  const seaUniforms = {
    uA: { value: texA }, uB: { value: texB },
    uOrigin: { value: new THREE.Vector2(WORLD0, WORLD0) },
    uScale: { value: uvS }, uBias: { value: uvB }, uDx: { value: DX }, uTex: { value: 1 / N },
    uSun: { value: new THREE.Vector3(...sunDir) },
    uCamPos: { value: new THREE.Vector3() },
    uFogD: { value: 0.00025 }, uFogCol: { value: new THREE.Vector3(0.68, 0.82, 0.93) },
    uT: { value: 0 },
  };
  seaU = seaUniforms;
  const seaMat = new THREE.ShaderMaterial({ uniforms: seaUniforms, vertexShader: SEA_VS, fragmentShader: SEA_FS, extensions: { derivatives: true } });
  seaFar = new THREE.Mesh(makeGrid(L, N - 1), seaMat);
  scene.add(seaFar);

  const SPAN = 900, PR = 240;
  const nearU = {
    uA: { value: texA }, uB: { value: texB },
    uOrigin: { value: new THREE.Vector2(WORLD0, WORLD0) },
    uScale: { value: uvS }, uBias: { value: uvB }, uDx: { value: DX }, uTex: { value: 1 / N },
    uSun: seaUniforms.uSun, uCamPos: seaUniforms.uCamPos, uFogD: seaUniforms.uFogD, uFogCol: { value: new THREE.Vector3(0.68, 0.82, 0.93) }, uT: seaUniforms.uT,
  };
  seaNear = new THREE.Mesh(makeGrid(SPAN, PR), new THREE.ShaderMaterial({ uniforms: nearU, vertexShader: SEA_VS, fragmentShader: SEA_FS, extensions: { derivatives: true } }));
  scene.add(seaNear);
  seaNear.userData = { SPAN, uniforms: nearU };

  // ---- sand (built from the CURRENT bathymetry; refreshSand() after re-seed) ----
  buildSandMesh();

  // sky dome
  skyMesh = new THREE.Mesh(new THREE.SphereGeometry(5600, 24, 16),
    new THREE.ShaderMaterial({ uniforms: { uSun: { value: new THREE.Vector3(...sunDir) }, uT: seaUniforms.uT }, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false }));
  scene.add(skyMesh);

  // horizon disc: open ocean fading to fog beyond the sim domain
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5400, 48),
    new THREE.ShaderMaterial({
      uniforms: { uCamPos: seaUniforms.uCamPos, uFogD: { value: 0.0003 }, uFogCol: seaUniforms.uFogCol, uDeep: { value: new THREE.Vector3(0.04, 0.27, 0.52) } },
      vertexShader: `varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vW; uniform vec3 uCamPos, uFogCol, uDeep; uniform float uFogD;
        void main(){ float d = length(uCamPos - vW); float f = 1.0 - exp(-d*d*uFogD*uFogD*0.9);
        vec3 c = mix(mix(uDeep, uFogCol, 0.35), uFogCol, f); gl_FragColor = vec4(c, 1.0); }`,
      depthWrite: false,
    }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = -6;
  disc.renderOrder = -1;
  scene.add(disc);

  // tube mouth rings
  for (let t = 0; t < MAX_TUBES; t++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.16, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    ring.visible = false; scene.add(ring); ringMeshes.push(ring);
  }
  buildTubeRoofs();
  buildCoastline();
  try { buildPostFX(); } catch (e) { console.warn('post-fx unavailable', e); postRT = null; }

  buildParticles();
  buildRiderMesh();
  buildHUDRefs();

  window.addEventListener('resize', onResize); onResize();
}
function fillSandVerts(v) {
  for (let j = 0; j < N; j++) {
    const z = WORLD0 + j * DX;
    for (let i = 0; i < N; i++) {
      const k = i + j * N, o = k * 3;
      v[o] = WORLD0 + i * DX;
      v[o + 1] = -D[k] + 0.05 + landBoost(z) + 1.5 * sn(WORLD0 + i * DX * 0.012, z * 0.012, bathySeed ^ 88);
      v[o + 2] = z;
    }
  }
}
function buildSandMesh() {
  const sg = new THREE.BufferGeometry();
  const verts = new Float32Array(N * N * 3);
  fillSandVerts(verts);
  const idxArr = [];
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = i + j * N, b = a + 1, c = a + N, d = c + 1;
    idxArr.push(a, c, b, b, c, d);
  }
  sg.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  sg.setIndex(idxArr);
  sg.computeVertexNormals();
  sandMesh = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 1 }));
  scene.add(sandMesh);
}
function refreshSand() {
  if (HEADLESS || !sandMesh) return;
  const at = sandMesh.geometry.attributes.position;
  fillSandVerts(at.array);
  at.needsUpdate = true;
  sandMesh.geometry.computeVertexNormals();
}

/* ---- coastline: flat-shaded headlands, clifftop villas, pine belts, offshore islands ---- */
function lhash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function lvnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  return lerp(lerp(lhash(i, j), lhash(i + 1, j), sx), lerp(lhash(i, j + 1), lhash(i + 1, j + 1), sx), sz);
}
function lfbm(x, z) { let s = 0, a = 0.5; for (let k = 0; k < 4; k++) { s += a * lvnoise(x, z); x = x * 2.03 + 3.1; z = z * 2.03 - 1.7; a *= 0.5; } return s; }
function headlandH(x, z) {
  const dz = z - Z_SHORE;
  if (dz < -80) return -1;                                  // open water: no land
  const u = x * 0.0016, v = dz * 0.0022;
  const mask = lfbm(u * 1.25, v * 1.25);
  let h = 76 * sstep(0.4, 0.66, mask) + 15 * lfbm(u * 3.5 + 9, v * 3.5);      // table-top plateaus, rough crowns
  h -= 24 * Math.pow(lfbm(u * 5 + 2, v * 5), 3) * sstep(0.3, 0.6, mask);      // gullies carved through the cliff
  h *= sstep(-30, 150, dz);                                                   // the wall steps up right behind the dunes
  h += 62 * sstep(430, 980, x) * sstep(0.35, 0.7, mask);                      // big headlands to the right
  h += 48 * sstep(-1400, -2200, x) * sstep(0.4, 0.7, mask);                   // and one point to the left
  return Math.max(0, h) + landBoost(Math.min(z, Z_SHORE + 260));
}
function buildCoastline() {
  const W = 7200, Dp = 1000, SX = 108, SZ = 26;
  const g = new THREE.PlaneGeometry(W, Dp, SX, SZ);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position.array;
  const cols = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    pos[i + 2] += Z_SHORE + 460;
    const h = headlandH(pos[i], pos[i + 2]);
    pos[i + 1] = pos[i + 2] < Z_SHORE + 60 ? Math.max(h, 1.6) : Math.max(h, 0);   // dry-sand apron, never z-fights with the mesh
    const o = i;                                            // sandstone walls, grass only on the plateau
    const grass = sstep(50, 66, h) * (0.45 + 0.55 * lfbm(pos[i] * 0.02, pos[i + 2] * 0.02));
    let r = lerp(0.80, 0.30, grass), gr = lerp(0.62, 0.58, grass), b = lerp(0.42, 0.30, grass);
    const sh = 0.85 + 0.3 * lfbm(pos[i] * 0.012 + 5, pos[i + 2] * 0.012);   // sun-baked patchiness
    cols[o] = r * sh; cols[o + 1] = gr * sh; cols[o + 2] = b * sh;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  land.frustumCulled = false;
  scene.add(land);

  const dummy = new THREE.Object3D();
  // clifftop villas: white boxes + terracotta roofs
  const spots = [];
  for (let k = 0; k < 400 && spots.length < 26; k++) {
    const x = -L2 - 200 + lhash(k * 7.13 + 1, 3.37) * (W - 800), z = Z_SHORE + 180 + lhash(k * 3.71, 9.13) * 460;
    const h = headlandH(x, z);
    if (h > 42 && h < 120) spots.push([x, h, z]);
  }
  const villa = new THREE.InstancedMesh(new THREE.BoxGeometry(16, 7, 11), new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.9, flatShading: true }), Math.max(spots.length, 1));
  const roof = new THREE.InstancedMesh(new THREE.ConeGeometry(12.5, 6, 4), new THREE.MeshStandardMaterial({ color: 0xc05a3a, roughness: 0.95, flatShading: true }), Math.max(spots.length, 1));
  spots.forEach((s, k) => {
    dummy.position.set(s[0], s[1] + 3.4, s[2]); dummy.rotation.y = lhash(k, 1.7) * 0.9 - 0.45; dummy.scale.set(1, 1, 1);
    dummy.updateMatrix(); villa.setMatrixAt(k, dummy.matrix);
    dummy.position.y = s[1] + 9.9; dummy.rotation.y += 0.7; dummy.scale.set(0.86, 1, 0.7);
    dummy.updateMatrix(); roof.setMatrixAt(k, dummy.matrix);
  });
  villa.count = roof.count = spots.length;
  scene.add(villa, roof);
  // pine belt
  const pines = [];
  for (let k = 0; k < 900 && pines.length < 140; k++) {
    const x = -L2 - 500 + lhash(k * 5.31 + 7, 1.13) * (W - 200), z = Z_SHORE + 120 + lhash(k * 2.17, 5.31) * 700;
    const h = headlandH(x, z);
    if (h > 26 && h < 140) pines.push([x, h, z]);
  }
  const pine = new THREE.InstancedMesh(new THREE.ConeGeometry(4.5, 22, 6), new THREE.MeshStandardMaterial({ color: 0x25512f, roughness: 1, flatShading: true }), Math.max(pines.length, 1));
  pines.forEach((s, k) => {
    dummy.position.set(s[0], s[1] + 9, s[2]); dummy.rotation.y = lhash(k, 4.1) * 3; dummy.scale.set(1, 0.8 + lhash(k, 8.2) * 0.7, 1);
    dummy.updateMatrix(); pine.setMatrixAt(k, dummy.matrix);
  });
  pine.count = pines.length;
  scene.add(pine);
  // offshore islands fading left, like the reference's receding coast
  const isl = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshStandardMaterial({ color: 0x5f7d96, roughness: 1, flatShading: true }), 4);
  [[-2300, Z_SHORE + 120, 220, 70], [-2900, Z_SHORE + 60, 160, 46], [-3400, Z_SHORE + 20, 110, 30], [-1750, Z_SHORE + 260, 150, 40]].forEach((s, k) => {
    dummy.position.set(s[0], s[3] * 0.45, s[1]); dummy.scale.set(s[2], s[3], s[2] * 0.7); dummy.rotation.y = k * 1.3;
    dummy.updateMatrix(); isl.setMatrixAt(k, dummy.matrix);
  });
  scene.add(isl);
  // beach umbrellas near the waterline
  const umb = new THREE.InstancedMesh(new THREE.ConeGeometry(3.2, 2.2, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 16);
  const colsU = [[0.9, 0.25, 0.2], [0.15, 0.4, 0.85], [0.95, 0.8, 0.2], [0.2, 0.65, 0.35]];
  for (let k = 0; k < 16; k++) {
    const x = -L2 + 150 + lhash(k * 9.1, 2.2) * (2 * L2 - 300), z = Z_SHORE - 30 - lhash(k * 4.4, 7.7) * 55;
    dummy.position.set(x, smp(D, x, z) > 3 ? 1.4 : 2.6, z); dummy.rotation.set(0, lhash(k, 3) * 3, 0.08); dummy.scale.set(1, 1, 1);
    dummy.updateMatrix(); umb.setMatrixAt(k, dummy.matrix);
    umb.setColorAt(k, new THREE.Color(...colsU[k % 4]));
  }
  scene.add(umb);
}
function landBoost(z) {
  if (z < Z_SHORE - 40) return 0;
  const t = (z - (Z_SHORE - 40)) / 300;
  return Math.min(16, t * t * 20); // berm + dunes
}
function makeGrid(size, res) {
  const g = new THREE.BufferGeometry();
  const v = new Float32Array((res + 1) * (res + 1) * 3);
  let o = 0;
  for (let j = 0; j <= res; j++) for (let i = 0; i <= res; i++) {
    v[o++] = -size / 2 + (i / res) * size; v[o++] = 0; v[o++] = -size / 2 + (j / res) * size;
  }
  const idx = [];
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const a = i + j * (res + 1), b = a + 1, c = a + res + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setIndex(idx);
  return g;
}
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera3.aspect = w / h; camera3.updateProjectionMatrix();
  if (postRT) { postRT.setSize(w, h); post.mat.uniforms.uRes.value.set(w, h); }
}

/* ---- per-frame texture sync (pack to half-float) ---- */
let toHalf = null;
function syncTextures() {
  if (!toHalf) toHalf = THREE.DataUtils.toHalfFloat;
  let o = 0;
  for (let k = 0; k < NN; k++) {
    aArr[o] = toHalf(eta[k]); aArr[o + 1] = toHalf(D[k]); aArr[o + 2] = toHalf(clamp(brk[k], 0, 3)); aArr[o + 3] = 0;
    bArr[o] = toHalf(clamp(fmd[k], 0, 1.5)); bArr[o + 1] = toHalf(clamp(crl[k], 0, 1.5)); bArr[o + 2] = 0; bArr[o + 3] = 15360; // half-float 1.0
    o += 4;
  }
  texA.needsUpdate = true; texB.needsUpdate = true;
}

/* ============================ 11. camera ============================= */
function updateCamera(dt) {
  const r = rider;
  const spd = Math.hypot(r.vx, r.vz);
  const a = r.mode === 'paddle' ? r.heading : r.vdir;
  let tx, tz, ty, lx, lz, ly;
  const surfY = smp(eta, r.x, r.z);
  const sfc = (r.mode === 'air') ? Math.max(surfY, r.y) : surfY;   // during an air, anchor to the rider, not the trough
  const envC = smp(env, r.x, r.z);      // local wave amplitude — the camera must clear this
  // horizontal unit vectors: the swell travels shoreward, so +grad(D) points OUT TO SEA.
  // The cam works from the beach-side shoulder looking back at the rider — the wall fills
  // the frame behind them instead of blocking the view
  const e0 = 34;
  const Dgx = smp(D, r.x + e0, r.z) - smp(D, r.x - e0, r.z);
  const Dgz = smp(D, r.x, r.z + e0) - smp(D, r.x, r.z - e0);
  const Dgl = Math.hypot(Dgx, Dgz) + 1e-6;
  const offx = Dgx / Dgl, offz = Dgz / Dgl, shx = -offx, shz = -offz;
  const tube = (r.mode === 'tube');
  const w = [offz, -offx];                                   // along the wave crest line (the peel axis)
  const vd = Math.cos(a) * w[0] + Math.sin(a) * w[1];
  if (Math.abs(vd) > 0.12) camLineSign = vd > 0 ? 1 : -1;    // persistent down-the-line direction
  const sgn = camLineSign;
  // all cams look AT the rider from an inside/up-line position: the sight line then
  // continues out to sea, so the wall always towers behind them (never between us and them)
  lx = r.x; lz = r.z;
  ly = surfY + 2.2 + envC * 0.15;                       // look at the body; the wall towers behind it anyway
  tx = r.x + shx * 22 - Math.cos(a) * 6; tz = r.z + shz * 22 - Math.sin(a) * 6;
  ty = sfc + 9 + spd * 0.18 + envC * 0.6;
  if (tube && r.curTube) {
    const tb = r.curTube, tr = clamp(tb.r, 4, 34), pts = tb.pts;
    // inside the arch: corridor runs along the spine; anchor heights to the SMOOTHED envelope so
    // raw η spikes in the collapse zone can't shove the cam into the wave wall or above the lip
    let sBest = 0, sd = 1e18;
    for (let i = 0; i < pts.length; i++) { const dx = pts[i].x - r.x, dz = pts[i].z - r.z, d2 = dx * dx + dz * dz; if (d2 < sd) { sd = d2; sBest = i; } }
    const p0 = pts[sBest], pB = pts[Math.max(0, sBest - 1)], pF = pts[Math.min(pts.length - 1, sBest + 1)];
    let ax = pF.x - pB.x, az = pF.z - pB.z; const al = Math.hypot(ax, az) + 1e-6; ax /= al; az /= al;
    const sp = Math.hypot(r.vx, r.vz) + 1e-6, mx = r.vx / sp, mz = r.vz / sp;
    if (ax * mx + az * mz < 0) { ax = -ax; az = -az; }                       // forward = the way we're traveling
    const wy = 0.45 * smp(eta, p0.x, p0.z) + 0.55 * smp(env, p0.x, p0.z) - tr * 0.12;  // ring center (roof-anchored)
    tx = r.x - mx * tr * 0.55; tz = r.z - mz * tr * 0.55;
    ty = wy + tr * 0.42 + clamp((r.y || 0) - wy, -tr * 0.32, tr * 0.14);     // ride the pocket, but stay inside the dome
    lx = p0.x + ax * tr * 3.2 + mx * tr * 0.9; lz = p0.z + az * tr * 3.2 + mz * tr * 0.9;
    ly = wy + tr * 0.5;
  } else if (r.mode === 'ride' || r.mode === 'air') {
    // up-the-line shoulder cam: on the peak, beside the line, looking across the rider to sea
    const back = clamp(12 + spd * 0.4, 12, 22);
    tx = r.x + shx * back * 0.45 + w[0] * sgn * back * 1.1;
    tz = r.z + shz * back * 0.45 + w[1] * sgn * back * 1.1;
    ty = sfc + 4.5 + spd * 0.12 + envC * 0.2;
  } else {
    // lineup / wipeout cam: from the inside, the rider faces an oncoming set head-on
    tx = r.x + shx * 22 - Math.cos(a) * 6; tz = r.z + shz * 22 - Math.sin(a) * 6;
    ty = sfc + 9 + spd * 0.18 + envC * 0.6;
  }
  // keep camera above water & inside domain
  if (!tube) {
    // lift over any swell crest standing between us and the rider (the "behind the wave" fix).
    // riding: the line of sight runs along the shoulder, so a light skim clears it —
    // big lifts turn the shot into a drone and murder the sense of scale
    let m = smp(eta, tx, tz);
    for (let s = 1; s <= 6; s++) {
      const t = s / 7;
      m = Math.max(m, smp(eta, tx + (r.x - tx) * t, tz + (r.z - tz) * t));
    }
    const lift = (r.mode === 'paddle' || r.mode === 'wipeout') ? 6.5 + spd * 0.1 : 3.5;
    ty = Math.max(ty, m + lift);
  }
  tx = clamp(tx, -L2 + 40, L2 - 40); tz = clamp(tz, -L2 + 40, L2 + 250);
  // cinematic opening: a wide drone over the swell that swoops in behind the rider
  if (introT > 0) {
    introT = Math.max(0, introT - dt);
    const e = clamp(introT / 6.5, 0, 1), s = e * e * (3 - 2 * e);
    tx = lerp(tx, r.x + Math.cos(a) * 210, s);        // out in front, on the open swell
    tz = lerp(tz, r.z - 240, s);                      // offshore side
    ty = lerp(ty, smp(eta, r.x, r.z) + 75, s);         // high establishing shot
    lx = lerp(lx, r.x, s); lz = lerp(lz, r.z, s); ly = lerp(ly, surfY + 8, s);
  }
  const k = clamp(dt * 4.5, 0, 1);
  camState.x = lerp(camState.x, tx, k); camState.y = lerp(camState.y, ty, k); camState.z = lerp(camState.z, tz, k);
  camera.shake = Math.max(0, camera.shake - dt * 1.6);
  camera.slowmo = Math.max(0, camera.slowmo - dt * 0.8);
  const sh = camera.shake;
  camPos.set(camState.x + (Math.random() - 0.5) * sh * 5, camState.y + (Math.random() - 0.5) * sh * 5, camState.z + (Math.random() - 0.5) * sh * 4);
  camera3.position.copy(camPos);
  camLook.lerp(new THREE.Vector3(lx, ly, lz), clamp(dt * 5.5, 0, 1));
  camera3.lookAt(camLook);
  const bank = clamp((r.rail || 0) * 0.055 + (r.mode === 'air' ? Math.sin(r.spin) * 0.035 : 0), -0.085, 0.085);
  camera3.rotateZ(bank);
  const fovT = introT > 0 ? 86 : (tube ? 95 : (r.mode === 'air' ? 78 : 70));
  camera3.fov = lerp(camera3.fov, fovT, dt * 2.5); camera3.updateProjectionMatrix();
  skyMesh.position.set(camera3.position.x, 0, camera3.position.z);
  seaNear.position.set(Math.round(r.x / DX) * DX, 0, Math.round(r.z / DX) * DX);
  seaNear.userData.uniforms.uOrigin.value.set(WORLD0 - seaNear.position.x, WORLD0 - seaNear.position.z);
}

/* ============================ 12. HUD ================================ */
let H = {};
function buildHUDRefs() {
  for (const id of ['speed', 'score', 'combo', 'waveH', 'centerMsg', 'feed', 'breathBar', 'minimap', 'startOverlay', 'summary', 'summaryTxt', 'best', 'statusLine', 'timer', 'spotName', 'boostSegs'])
    H[id] = document.getElementById(id);
  H.miniCtx = H.minimap ? H.minimap.getContext('2d') : null;
  H.miniImg = H.miniCtx ? H.miniCtx.createImageData(N, N) : null;
}
function updateHUD() {
  const r = rider, spd = Math.hypot(r.vx, r.vz);
  H.speed && (H.speed.textContent = (spd * 3.6).toFixed(0));
  H.score && (H.score.textContent = (session.total + r.rideScore).toLocaleString('en-US'));
  H.best && (H.best.textContent = String(session.best));
  H.combo && (H.combo.textContent = combo.n > 0 ? '×' + (1 + combo.n * 0.25).toFixed(2) : '');
  H.waveH && (H.waveH.textContent = r.waveH ? (r.waveH * 1.1).toFixed(1) + ' m' : '—');
  H.breathBar && (H.breathBar.style.width = (rider.breath * 100) + '%');
  if (H.timer) { const tt = Math.max(0, Math.floor(simT - simT0)); H.timer.textContent = Math.floor(tt / 60) + ':' + String(tt % 60).padStart(2, '0'); }
  if (H.boostSegs && !updateHUD._segs) updateHUD._segs = H.boostSegs.querySelectorAll('i');
  if (updateHUD._segs) { const lit = Math.round(boostE * 8); for (let s = 0; s < 8; s++) updateHUD._segs[s].className = s < lit ? 'on' : ''; }
  let msg = '';
  if (r.mode === 'tube') msg = '🌊 BARREL';
  else if (r.mode === 'air') msg = '✈ AIR';
  else if (r.mode === 'wipeout') msg = 'WIPED OUT';
  else if (r.mode === 'ride') msg = 'RIDING' + (r.lipNear ? ' — [E] HIT LIP' : (spd > 10 ? ' · ' + (spd * 3.6).toFixed(0) + ' km/h' : ''));
  else if (r.duck > 0.4) msg = 'DUCK DIVING';
  else msg = 'PADDLE — find the peak';
  H.centerMsg && (H.centerMsg.textContent = msg);
  if (H.feed) {
    trickFeed = trickFeed.filter(e => (e.t -= 0.05) > 0);
    H.feed.innerHTML = trickFeed.map(e => '<div class="ev ' + e.cls + '">' + e.txt.replace(/\+(\d+)/, '<s>+$1</s>') + '</div>').join('');
  }
}
let showEventQueue = [];
function showEvent(txt) { banner(txt, 'good'); }
function showRideSummary(scoreVal, reason) {
  if (!H.summary) return;
  H.summaryTxt.innerHTML = '<b>' + (rider.waveH || 0).toFixed(1) + ' m wave</b> — ' + reason +
    '<br>ride score <span class="num">' + scoreVal + '</span><br>session <span class="num">' + session.total + '</span> · best <span class="num">' + session.best + '</span>';
  H.summary.style.display = 'flex';
  setTimeout(() => { if (H.summary) H.summary.style.display = 'none'; }, 3400);
}
let mapFrame = 0;
function updateMinimap() {
  if (!H.miniCtx) return;
  if ((mapFrame++ % 2) === 0) return;
  const img = H.miniImg, px = img.data;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = i + j * N, o = (i + (N - 1 - j) * N) * 4; // flip z so north is up
      const d = D[k];
      let r0, g0, b0;
      if (d < 0.6) { const t = clamp(landBoost(WORLD0 + j * DX) / 16, 0, 1); r0 = 216 - t * 40; g0 = 196 - t * 40; b0 = 154 - t * 50; }
      else { const t = clamp(d / 60, 0, 1); r0 = lerp(90, 8, t); g0 = lerp(160, 55, t); b0 = lerp(175, 90, t); }
      const f = clamp(fmd[k], 0, 1);
      r0 = lerp(r0, 250, f); g0 = lerp(g0, 252, f); b0 = lerp(b0, 255, f);
      px[o] = r0; px[o + 1] = g0; px[o + 2] = b0; px[o + 3] = 255;
    }
  }
  H.miniCtx.putImageData(img, 0, 0);
  const c = H.miniCtx;
  // rider dot
  c.fillStyle = '#3f3';
  c.fillRect(clamp(((rider.x + L2) / L) * N, 0, N) - 1.5, clamp((1 - (rider.z + L2) / L) * N, 0, N) - 1.5, 3, 3);
  // tubes
  c.strokeStyle = 'rgba(255,230,80,0.9)'; c.lineWidth = 1.5;
  for (const tb of tubes) {
    c.beginPath();
    for (let s = 0; s < tb.pts.length; s++) {
      const p = tb.pts[s], mx = ((p.x + L2) / L) * N, mz = (1 - (p.z + L2) / L) * N;
      s === 0 ? c.moveTo(mx, mz) : c.lineTo(mx, mz);
    }
    c.stroke();
  }
}

/* ============================ 13. audio ============================== */
const audio = { ctx: null, windGain: null, hissGain: null, tubeGain: null, master: null,
  init() {
    if (HEADLESS || audio.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = audio.ctx = new C();
    if (ctx.state === 'suspended') ctx.resume();
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const dd = nb.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < dd.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.99 * b0 + 0.01 * w; b1 = 0.96 * b1 + 0.04 * w; b2 = 0.85 * b2 + 0.15 * w; dd[i] = (b0 + b1 + b2) * 0.2; }
    audio.src = nb;
    const mk = (freq, type) => {
      const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(audio.master); s.start();
      return g;
    };
    audio.master = ctx.createGain(); audio.master.gain.value = 0.5;
    audio.muffle = ctx.createBiquadFilter(); audio.muffle.type = 'lowpass'; audio.muffle.frequency.value = 20000;
    audio.master.connect(audio.muffle); audio.muffle.connect(ctx.destination);
    audio.rumbleGain = mk(110, 'lowpass');
    audio.hissGain = mk(1600, 'highpass');
    audio.tubeGain = mk(70, 'lowpass');
    audio.birdGain = null;
  },
  update(dt) {
    if (!audio.ctx) return;
    const fin = (v, d) => isFinite(v) ? v : d;
    const spd = fin(Math.hypot(rider.vx, rider.vz), 0);
    let energy = 0;
    for (let k = 0; k < NN; k += 7) energy += Math.max(0, brk[k] - 0.8) * crest[k];
    energy = fin(clamp(energy * 0.00040, 0, 1), 0);
    audio.rumbleGain.gain.setTargetAtTime(0.35 + energy * 0.55, audio.ctx.currentTime, 0.25);
    audio.hissGain.gain.setTargetAtTime(fin(clamp((spd - 12) * 0.012, 0, 0.5) + (rider.duck > 0.5 ? 0.18 : 0), 0), audio.ctx.currentTime, 0.12);
    const inTube = rider.mode === 'tube';
    audio.tubeGain.gain.setTargetAtTime(inTube ? 0.75 : 0, audio.ctx.currentTime, 0.15);
    audio.muffle.frequency.setTargetAtTime(inTube ? 420 : (rider.duck > 0.6 ? 900 : 20000), audio.ctx.currentTime, 0.2);
  },
  whoosh(v, f0) {                       // swept noise burst — drop-ins, wipeouts, big sprays
    if (!audio.ctx) return;
    const ctx = audio.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = audio.src;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, f0 * 0.22), t + 0.65);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, v * 0.5), t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    s.connect(f); f.connect(g); g.connect(audio.master); s.start(); s.stop(t + 0.75);
  },
  thud(v) {
    if (!audio.ctx) return;
    const ctx = audio.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 46 + v * 22; o.type = 'sine';
    g.gain.setValueAtTime(v * 0.6, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    o.connect(g); g.connect(audio.master); o.start(); o.stop(ctx.currentTime + 0.4);
    const s = ctx.createBufferSource(); s.buffer = audio.src;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 800;
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(v * 0.4, ctx.currentTime);
    g2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    s.connect(f); f.connect(g2); g2.connect(audio.master); s.start(); s.stop(ctx.currentTime + 0.55);
  }
};

/* ============================ 14. input ============================== */
function bindInput() {
  const set = (code, v) => {
    switch (code) {
      case 'KeyW': case 'ArrowUp': rawK.up = v; break;
      case 'KeyS': case 'ArrowDown': rawK.dn = v; break;
      case 'KeyA': case 'ArrowLeft': input.lf = v; break;
      case 'KeyD': case 'ArrowRight': input.rt = v; break;
      case 'ShiftLeft': case 'ShiftRight': rawK.boost = v; break;
      case 'KeyE': case 'Space': if (code === 'KeyE') input.trick = v; break;
    }
  };
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    introT = 0;                      // any input skips the opening pan
    set(e.code, 1);
    if (e.code === 'Space') rawK.duck = 1;
    if (e.code === 'KeyR') { endRide('reset'); riderReset(); }
    if (e.code === 'KeyM') { if (audio.master) audio.master.gain.value = audio.master.gain.value > 0 ? 0 : 0.5; }
  });
  window.addEventListener('keyup', (e) => { set(e.code, 0); if (e.code === 'Space') rawK.duck = 0; });
  window.addEventListener('mousemove', (e) => {
    mouseSteer.v = clamp((e.clientX / window.innerWidth - 0.5) * 2.6, -1, 1);
    mouseSteer.at = performance.now();
  });
  bindTouch();
  // no pinch-zoom / double-tap-zoom on phones
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev =>
    document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
}

/* ---- touch controls: floating analog stick (left half) + GO / LIP buttons ---- */
function bindTouch() {
  const joy = document.getElementById('joy'), knob = document.getElementById('knob');
  if (!joy) return;
  const R = 58;
  let ox = 0, oy = 0;
  const showJoy = (x, y) => { joy.style.display = 'block'; joy.style.left = (x - R) + 'px'; joy.style.top = (y - R) + 'px'; knob.style.transform = 'translate(0,0)'; };
  const onDown = (e) => {
    if (!started) return;                                     // let the menu's taps through (iOS click is synthesized)
    introT = 0;
    for (const t of e.changedTouches) {
      if (t.target && t.target.closest && t.target.closest('button')) continue;      // buttons handle themselves
      if (tg.id < 0 && t.clientX < window.innerWidth * 0.55) {
        tg.id = t.identifier; tg.active = true; ox = t.clientX; oy = t.clientY; showJoy(ox, oy);
      }
    }
    e.preventDefault();
  };
  const onMove = (e) => {
    if (!started) return;
    for (const t of e.changedTouches) {
      if (t.identifier !== tg.id) continue;
      let dx = t.clientX - ox, dy = t.clientY - oy;
      const l = Math.hypot(dx, dy);
      if (l > R * 1.5) { dx *= R * 1.5 / l; dy *= R * 1.5 / l; }
      knob.style.transform = `translate(${dx.toFixed(0)}px,${dy.toFixed(0)}px)`;
      tg.x = clamp(dx / (R * 0.85), -1, 1);
      tg.up = dy < -R * 0.34 ? 1 : 0;
      tg.dn = dy > R * 0.5 ? 1 : 0;
    }
    e.preventDefault();
  };
  const onUp = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === tg.id) { tg.id = -1; tg.active = false; tg.x = tg.up = tg.dn = 0; joy.style.display = 'none'; }
    }
    if (e.cancelable) e.preventDefault();
  };
  window.addEventListener('touchstart', onDown, { passive: false });
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onUp, { passive: false });
  window.addEventListener('touchcancel', onUp, { passive: false });
  const btn = (id, on, off) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); introT = 0; el.classList.add('dn'); on(); }, { passive: false });
    const upf = (e) => { e.preventDefault(); el.classList.remove('dn'); if (off) off(); };
    el.addEventListener('touchend', upf, { passive: false });
    el.addEventListener('touchcancel', upf, { passive: false });
    el.addEventListener('mousedown', (e) => { e.preventDefault(); on(); });          // desktop click parity
    el.addEventListener('mouseup', (e) => { if (off) off(); });
  };
  btn('btnGo', () => { tg.boost = 1; tg.go = 1; }, () => { tg.boost = 0; tg.go = 0; });
  btn('btnLip', () => { input.trick = 1; }, null);
  btn('btnR', () => { endRide('reset'); riderReset(); }, null);
}

/* ---- post-processing: grade, vignette, speed smear, lens water, wipeout flash ---- */
let postRT, postScene, postCam, postQuad;
let post = { speed: 0, wet: 0, red: 0, flash: 0 };
function buildPostFX() {
  const w = window.innerWidth, h = window.innerHeight;
  postRT = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat, type: THREE.HalfFloatType,
  });
  if ('samples' in postRT) postRT.samples = MOBILE ? 0 : 4;   // MSAA into the target (WebGL2)
  postScene = new THREE.Scene();
  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tMap: { value: postRT.texture },
      uRes: { value: new THREE.Vector2(w, h) },
      uT: { value: 0 }, uSpeed: { value: 0 }, uWet: { value: 0 }, uRed: { value: 0 }, uFlash: { value: 0 },
      uSunScreen: { value: new THREE.Vector2(0.5, 0.4) },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`,
    fragmentShader: `precision highp float;
      varying vec2 vUv;
      uniform sampler2D tMap; uniform vec2 uRes; uniform float uT, uSpeed, uWet, uRed, uFlash; uniform vec2 uSunScreen;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 cc = vUv - 0.5; float r2 = dot(cc, cc);
        vec3 col = texture2D(tMap, vUv).rgb;
        // radial speed smear toward the center of frame
        float sm = uSpeed * 0.14;
        if (sm > 0.001) {
          vec3 acc = vec3(0.0);
          for (int i = 0; i < 5; i++) acc += texture2D(tMap, 0.5 + cc * (1.0 - sm * (0.2 + 0.2 * float(i)))).rgb;
          col = mix(col, acc / 5.0, clamp(uSpeed, 0.0, 1.0) * 0.55);
        }
        // anamorphic sun streak + bloom-ish glints
        float sun = texture2D(tMap, vec2(uSunScreen.x, uSunScreen.y)).g;
        // lens water: small refractive droplets that bead, glint and slide down
        if (uWet > 0.02) {
          for (int i = 0; i < 9; i++) {
            float fi = float(i);
            float seedx = h21(vec2(fi, 1.3)), seedy = h21(vec2(fi, 7.7));
            float rad = (0.004 + 0.009 * h21(vec2(fi, 3.1))) * (0.45 + 0.55 * uWet);
            float slide = fract(seedy + uT * (0.02 + 0.10 * h21(vec2(fi, 9.2))));
            vec2 c = vec2(mix(0.05, 0.95, seedx), 1.08 - slide * 1.2);
            float skyFade = 1.0 - 0.85 * smoothstep(0.40, 0.62, c.y);     // spray beads the water half of frame
            float wb = uWet * skyFade;
            if (wb < 0.02) continue;
            vec2 d = (vUv - c) * vec2(uRes.y / uRes.x, 1.0);
            float dist = length(d);
            if (dist < rad) {
              float nn = dist / rad;
              vec2 off = d * (0.10 - 0.45 * nn * nn);                      // gentle magnifier, bends at the rim
              col = mix(col, texture2D(tMap, vUv + off).rgb * vec3(1.02, 1.04, 1.07), wb * 0.4 * (1.0 - smoothstep(0.55, 1.0, nn)));
              col += vec3(0.9, 0.96, 1.0) * pow(nn, 10.0) * wb * 0.22;     // faint rim glint
              col *= 1.0 - 0.10 * wb * (1.0 - nn);                         // soft core shadow
            }
          }
        }
        // cinematic vignette
        col *= 1.0 - 0.5 * smoothstep(0.22, 0.85, r2 * 1.7);
        // split tone: cool the shadows, warm the highlights
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, col * vec3(0.80, 1.03, 1.08), 0.4 * (1.0 - smoothstep(0.0, 0.5, lum)));
        col = mix(col, col * vec3(1.08, 1.0, 0.86), 0.35 * smoothstep(0.5, 1.0, lum));
        // soft filmic toe
        col = clamp(col, 0.0, 1.0); col = col * col * (3.0 - 2.0 * col) * 0.5 + col * 0.5;
        // wipeout red throb + white flash on impact
        col = mix(col, vec3(1.0, 0.22, 0.12) * max(lum, 0.2), uRed * 0.5 * smoothstep(0.02, 0.7, r2));
        col += vec3(1.0) * uFlash;
        // film grain
        col += (h21(gl_FragCoord.xy + fract(uT) * vec2(17.3, 9.1)) - 0.5) * 0.014;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  postQuad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  postQuad.frustumCulled = false;
  postScene.add(postQuad);
  post.mat = mat;
}
let tubeRoofs = [];
const TRINGS = 16, TARC = 13;
const ROOF_A0 = 0.75, ROOF_A1 = Math.PI + 0.12;   // lip tip (airborne) → back seam into the face
function buildTubeRoofs() {
  for (let t = 0; t < MAX_TUBES; t++) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(TRINGS * TARC * 3);
    const col = new Float32Array(TRINGS * TARC * 3);
    for (let i = 0; i < TRINGS; i++) {
      for (let j = 0; j < TARC; j++) {
        const th = ROOF_A0 + (ROOF_A1 - ROOF_A0) * j / (TARC - 1);
        const o = (i * TARC + j) * 3;
        let cr = 0.20, cg = 0.50, cb = 0.53;                       // thin ceiling: backlit, glows
        if (j <= 1 || j >= TARC - 2) { cr = 0.85; cg = 0.92; cb = 0.95; }  // lip tip + face seam: aerated
        else if (Math.sin(th) > 0.8) { cr = 0.08; cg = 0.28; cb = 0.34; }  // thick top of the curl
        col[o] = cr; col[o + 1] = cg; col[o + 2] = cb;
      }
    }
    const idx = [];
    for (let i = 0; i < TRINGS - 1; i++) for (let j = 0; j < TARC - 1; j++) {
      const v = i * TARC + j;
      idx.push(v, v + TARC, v + 1, v + 1, v + TARC, v + TARC + 1);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.8, fog: true });
    const mesh = new THREE.Mesh(g, m);
    mesh.visible = false; mesh.frustumCulled = false;
    scene.add(mesh); tubeRoofs.push(mesh);
  }
}
function updateTubeRoofs() {
  for (let t = 0; t < tubeRoofs.length; t++) {
    const mesh = tubeRoofs[t], tb = tubes[t];
    if (!tb || tb.r < 5 || tb.pts.length < 4) { mesh.visible = false; continue; }
    // only show a roof you're actually inside, or closing on head-first — never as scenery
    const inMine = rider.curTube === tb && rider.mode === 'tube';
    let d2 = 1e18;
    for (const p of tb.pts) { const dx = p.x - rider.x, dz = p.z - rider.z; d2 = Math.min(d2, dx * dx + dz * dz); }
    if (!inMine && (d2 > 2500 || tb.r < 12)) { mesh.visible = false; continue; }   // >50 m & not yours: hide
    mesh.visible = true;
    const n = Math.min(TRINGS, tb.pts.length);
    const arr = mesh.geometry.attributes.position.array;
    // smoothed downwave vectors: per-cell gradients flip in the collapse zone — that's what tears the roof
    let Vx = 0, Vz = 1;
    for (let i = 0; i < n; i++) {
      const p = tb.pts[Math.min(i, tb.pts.length - 1)];
      const g2 = gradEta(p.x, p.z);
      const gl = Math.hypot(g2[0], g2[1]) + 1e-5;
      let vx = -g2[0] / gl, vz = -g2[1] / gl;
      if (i > 0) {
        if (vx * Vx + vz * Vz < 0) { vx = -vx; vz = -vz; }
        const bx = 0.55 * vx + 0.45 * Vx, bz = 0.55 * vz + 0.45 * Vz;
        const bl = Math.hypot(bx, bz) + 1e-5; vx = bx / bl; vz = bz / bl;
      }
      Vx = vx; Vz = vz;
      const u = n > 1 ? i / (n - 1) : 0.5;
      const taper = 0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) * (2 * u - 1)));
      const rr = tb.r * taper;
      // anchor to the smoothed envelope, not the raw broken crest — keeps the arch fair
      const wy = (smp(eta, p.x, p.z) + smp(env, p.x, p.z)) * 0.5 - rr * 0.12;
      for (let j = 0; j < TARC; j++) {
        const th = ROOF_A0 + (ROOF_A1 - ROOF_A0) * j / (TARC - 1);
        const o = (i * TARC + j) * 3;
        // the spine follows a constant-eta contour, so a fixed rim plane meets the water naturally —
        // sampling eta per vertex instead is what crumpled the sheet
        arr[o] = p.x + Vx * rr * 1.05 * Math.cos(th);
        arr[o + 1] = wy + rr * 1.02 * Math.sin(th);
        arr[o + 2] = p.z + Vz * rr * 1.05 * Math.cos(th);
      }
    }
    for (let i = n; i < TRINGS; i++) {  // collapse unused rings onto the last
      for (let j = 0; j < TARC; j++) {
        const src = ((n - 1) * TARC + j) * 3, o = (i * TARC + j) * 3;
        arr[o] = arr[src]; arr[o + 1] = arr[src + 1]; arr[o + 2] = arr[src + 2];
      }
    }
    mesh.geometry.attributes.position.needsUpdate = true;
  }
}

/* ============================ 15. main loop ========================== */
let started = false, rafLast = 0, simSpeed = 1;
let waveTrailTimer = 0, scanTimer = 0;
function gameLoop(now) {
  requestAnimationFrame(gameLoop);
  if (!started) return;
  const rawDt = clamp(((now || performance.now()) - rafLast) / 1000, 0.004, 0.05) || 0.016;
  rafLast = now || performance.now();
  const slow = camera.slowmo > 0.05 ? lerp(1, 0.35, clamp(camera.slowmo, 0, 1)) : 1;
  const dt = clamp(rawDt * slow * simSpeed, 0.004, 0.12);
  frameDt = dt;
  // physics
  etaPrev.set(eta);
  const SUB = (MOBILE ? 1 : 2) * simSpeed;   // phones: one substep is well inside CFL at 60 fps
  for (let s = 0; s < SUB; s++) simStep(dt / SUB);
  if (window.__chk) window.__chk('sim', simT);
  updateFields(dt);
  if (window.__chk) window.__chk('fields', simT);
  updateSwellEnvelope(dt);
  scanTimer -= dt;
  if (scanTimer <= 0) { scanTimer = 0.45; spawnTubeScan(); }
  tubesUpdate(dt);
  if (window.__chk) window.__chk('tubes', simT);
  mergeTouch();
  riderStep(dt);
  if (window.__chk) window.__chk('rider', simT);
  // effects
  particleSpawnFromWaves(dt);
  particleUpdate(rawDt);
  updateCamera(rawDt);
  updateRiderMesh(rawDt);
  // tube rings
  for (let t = 0; t < ringMeshes.length; t++) {
    const ring = ringMeshes[t], tb = tubes[t];
    if (tb && tb.r > 0.9) {
      ring.visible = true;
      ring.position.set(tb.mouth.x, smp(eta, tb.mouth.x, tb.mouth.z) + tb.r * 0.15, tb.mouth.z);
      const g = gradEta(tb.mouth.x, tb.mouth.z);
      ring.lookAt(tb.mouth.x - g[0] * 10, tb.r * 0.2, tb.mouth.z - g[1] * 10);
      const rr = clamp(tb.r * 1.05, 4, 32);
      ring.scale.set(rr, rr * 0.72, rr);
      ring.material.opacity = clamp((tb.r - 4) * 0.012, 0, 0.10);
    } else ring.visible = false;
  }
  updateTubeRoofs();
  syncTextures();
  if (seaU) seaU.uT.value = simT;
  audio.update(dt);
  // ---- post chain: scene → HDR target → grade/smear/wet lens → screen ----
  if (postRT) {
    const spd = Math.hypot(rider.vx, rider.vz);
    const inTube = rider.mode === 'tube';
    const wetT = inTube ? 1 : (rider.mode === 'wipeout' ? 0.75 : (smp(brk, rider.x, rider.z) > 0.7 ? 0.4 : 0));
    post.wet += (wetT - post.wet) * clamp(rawDt * (wetT > post.wet ? 7 : 0.55), 0, 1);
    post.speed += ((clamp((spd - 12) / 16, 0, 1) * 0.7 + (inTube ? 0.5 : 0)) - post.speed) * clamp(rawDt * 2.2, 0, 1);
    post.red = Math.max(0, post.red - rawDt * 0.85);
    post.flash = Math.max(0, post.flash - rawDt * 3.2);
    const pu = post.mat.uniforms;
    pu.uT.value = simT; pu.uSpeed.value = post.speed; pu.uWet.value = post.wet;
    pu.uRed.value = post.red; pu.uFlash.value = post.flash;
    renderer.setRenderTarget(postRT);
    renderer.render(scene, camera3);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  } else renderer.render(scene, camera3);
  updateHUD();
  updateMinimap();
}

/* ============================ 16. boot =============================== */
function startGame(spotKey) {
  const spot = SPOTS[spotKey];
  if (!HEADLESS && H.spotName) H.spotName.textContent = spot.name;
  swell.ang1 = spot.ang1 * Math.PI / 180;
  swell.T1 = spot.T1 * (0.92 + Math.random() * 0.16);
  swell.L1 = 1.561 * swell.T1 * swell.T1;
  swell.T2 = swell.T1 * (1.2 + Math.random() * 0.35);
  swell.L2w = 1.561 * swell.T2 * swell.T2;
  swell.wedge = spot.wedge; swell.barK = spot.barK;
  swell.base = spotKey === 'slab' ? 11 : 9.5;
  swell.seed = (Math.random() * 65535) | 0;
  bathySeed = spot.seed0 + ((Math.random() * 1000) | 0);
  swell.peakX = spot.peakX + sn(3, 1, bathySeed) * 140;
  eta.fill(0); etaPrev.fill(0); U.fill(0); V.fill(0); env.fill(0); brk.fill(0);
  fmd.fill(0); crl.fill(0); Cu.fill(0); Cv.fill(0); tubes.length = 0;
  simT = 0; setEnv1 = 0.7; session.riding = 0; session.total = 0; session.waves = 0;
  buildBathymetry();
  buildSponge();
  refreshSand();
  riderReset();
  if (HEADLESS) { finishStartGame(); return; }
  // paint the loading card first — the warm-up below blocks the main thread for a second
  document.getElementById('startOverlay').style.display = 'none';
  const lov = document.getElementById('loadOverlay');
  if (lov) lov.style.display = 'flex';
  setTimeout(finishStartGame, 90);
}
function finishStartGame() {
  // warm up: fill the 2400 m domain with the swell train (big dt to save real time)
  for (let s = 0; s < (MOBILE ? 440 : 620); s++) { etaPrev.set(eta); simStep(0.16); simStep(0.16); updateFields(0.32); updateSwellEnvelope(0.32); }
  simT0 = simT;
  started = true;
  if (!HEADLESS) {
    audio.init();
    document.getElementById('startOverlay').style.display = 'none';
    const lov = document.getElementById('loadOverlay'); if (lov) lov.style.display = 'none';
    document.getElementById('hud').style.display = 'block';
    rafLast = performance.now();
    const q = new URLSearchParams(location.search);
    introT = q.get('auto') ? 0 : 6.5;   // rigs with ?auto skip the opening pan
  }
}
function buildSponge() {
  for (let i = 0; i < N; i++) {
    const edge = Math.min(i, N - 1 - i);
    spX[i] = edge < 12 ? 1 - 0.13 * Math.pow(1 - edge / 12, 2) : 1;
  }
}

/* browser boot */
if (!HEADLESS) {
  window.addEventListener('DOMContentLoaded', () => {
    initThree(document.getElementById('c'));
    bindInput();
    buildSponge(); buildBathymetry();
    requestAnimationFrame(gameLoop);
    for (const btn of document.querySelectorAll('[data-spot]'))
      btn.addEventListener('click', () => {
        try { audio.init(); } catch (e) { /* iOS needs the gesture-time unlock; audio.update guards the rest */ }
        startGame(btn.dataset.spot);
      });
    // headless/render-test hook: index.html?auto=wedge[&secs=8]
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('speed')) simSpeed = clamp(parseFloat(q.get('speed')) || 1, 1, 5);
      if (q.get('auto')) setTimeout(() => startGame(q.get('auto')), 60);
    } catch (e) { /* noop */ }
  });
}

/* ====================== 17. headless smoke test ====================== */
if (HEADLESS) {
  startGame((process.argv[2] || 'wedge'));
  const STEPS = 1500;             // 50 s
  let maxEta = 0, maxBrk = 0, nans = 0, breakCells = 0, tubeFrames = 0, maxRide = 0, airT = 0;
  let drops = 0;
  input.up = 1;                   // autopaddle toward shore
  for (let s = 0; s < STEPS; s++) {
    // simple AI: point at the wall when it's behind us
    etaPrev.set(eta);
    simStep(1 / 60); simStep(1 / 60);
    updateFields(1 / 30);
    updateSwellEnvelope(1 / 30);
    if (s % 15 === 0) spawnTubeScan();
    tubesUpdate(1 / 15);
    riderStep(1 / 30);
    if (rider.mode === 'ride' || rider.mode === 'tube') { maxRide = Math.max(maxRide, Math.hypot(rider.vx, rider.vz)); drops++; }
    if (rider.mode === 'tube') tubeFrames++;
    if (rider.mode === 'air') airT += 1 / 30;
    for (let k = 0; k < NN; k += 4) {
      if (!isFinite(eta[k]) || !isFinite(U[k]) || !isFinite(V[k])) nans++;
      const ae = Math.abs(eta[k]); if (ae > maxEta) maxEta = ae;
      if (brk[k] > maxBrk) maxBrk = brk[k];
      if (brk[k] > 1) breakCells++;
    }
  }
  console.log('LIPLINE headless run: ' + STEPS * 2 + ' SWE substeps (' + simT.toFixed(0) + 's) spot=' + (process.argv[2] || 'wedge'));
  console.log('  max|eta|      =', maxEta.toFixed(2), 'm');
  console.log('  maxBreak B    =', maxBrk.toFixed(2), '| breaking cells (sampled):', breakCells);
  console.log('  tubes spawned =', session.tubeSpawns, '| ridden-into:', session.tubes, '| tube time:', (tubeFrames / 30).toFixed(1) + 's');
  console.log('  ride frames   =', drops, '| max ride speed:', (maxRide * 3.6).toFixed(0) + ' km/h', '| air:', airT.toFixed(1) + 's');
  console.log('  rider:', rider.mode, 'at', rider.x.toFixed(0) + ',' + rider.z.toFixed(0), '| waveH', (rider.waveH || 0).toFixed(1), 'm');
  console.log('  NaN events:', nans, '| score so far:', session.total + rider.rideScore);
  if (nans > 0 || maxEta > 160) { console.error('SIM UNSTABLE'); process.exit(1); }
  if (maxBrk < 0.9) { console.error('WAVES NEVER BREAK — check bathymetry'); process.exit(2); }
  console.log('SIM OK');
}
