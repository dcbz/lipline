// Linearized, variable-depth shallow water on a C grid (metres, seconds).
// x points shoreward, z runs along the wall. The grid never moves with the camera.
(function (root) {
  const G = 9.81,
    DX = 0.625,
    DT = 1 / 30,
    N = 209,
    M = 425,
    WALL = 15,
    X0 = WALL - (N - 1) * DX,
    Z0 = -82.5;
  const size = N * M,
    clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const gauss = (x) => Math.exp(-x * x);
  const field = () => new Float32Array(size);
  const spots = {
    right: { length: 13, height: 3.55, width: 3.75, depth: 4.28, periods: [7.35], side: 1.85, hollow: 0.85 },
    slab: { length: 10, height: 4.25, width: 3.05, depth: 3.95, periods: [5.55], side: 2.05, hollow: 1.22 },
    wedge: { length: 12, height: 3.85, width: 3.48, depth: 4.16, periods: [4.5, 8.9], side: 2.38, hollow: 1 },
  };
  class Wave {
    constructor() {
      this.h = field();
      this.u = field();
      this.v = field();
    }
    // h at cell centres. u,v are depth-integrated transports at the east/north faces.
    advance(sea) {
      const { h, u, v } = this,
        { cx, cz, damp } = sea;
      const k = DT / DX;
      for (let j = 0; j < M - 1; j++) {
        const end = (j + 1) * N;
        for (let i = j * N; i < end; i++) {
          u[i] = (u[i] - cx[i] * (h[i + 1] - h[i])) * damp[i];
          v[i] = (v[i] - cz[i] * (h[i + N] - h[i])) * damp[i];
        }
        u[end - 1] = 0; // impermeable rock boundary, zero normal flux
      }
      for (let j = 1; j < M - 1; j++) {
        const end = (j + 1) * N;
        for (let i = j * N + 1; i < end; i++) {
          h[i] = (h[i] - k * (u[i] - u[i - 1] + v[i] - v[i - N])) * damp[i];
        }
      }
    }
  }
  class Ocean {
    constructor(key, seed = 0, wall = true) {
      const p = (this.spot = spots[key]);
      this.seed = seed;
      this.time = this.acc = 0;
      this.depth = field();
      this.cx = field();
      this.cz = field();
      this.damp = field();
      this.main = new Wave();
      this.side = new Wave();
      this.h = field();
      this.foam = field();
      this.crest = new Float32Array(M);
      this.wall = wall;
      const c = Math.sqrt(G * p.depth),
        nz = c / 9.36 + 0.007 * Math.sin(seed * 7),
        nx = Math.sqrt(1 - nz * nz);
      // Set the initial swell and finite, oblique side packets once. No timed
      // forces or replayed ramps: their subsequent paths follow the depth grid.
      const packets = p.periods.map((s, i) => {
        const t = s + 0.34 * Math.sin(seed * 2.4 + i * 0.7);
        const vz = -0.46 + 0.045 * Math.sin(seed * 1.3 + i),
          vx = Math.sqrt(1 - vz * vz);
        return { vx, vz, x: 2 * WALL - vx * c * t, z: (9.36 - vz * c) * t };
      });
      for (let j = 0; j < M; j++) {
        const z = Z0 + j * DX;
        for (let i = 0; i < N; i++) {
          const x = X0 + i * DX,
            k = i + N * j;
          const reef = gauss((x + 3 + 2 * Math.sin(z * 0.13 + seed)) / 6);
          const channel = 0.5 + 0.5 * Math.sin(z * 0.19 + seed);
          this.depth[k] =
            p.depth - (key === 'slab' ? 1.46 : 0.84) * reef * channel + 0.23 * Math.sin(z * 0.075 + x * 0.09);
          const edge = Math.min(i, j, M - 1 - j, wall ? N : N - 1 - i);
          this.damp[k] = 0.99986 - 0.13 * clamp(1 - edge / 16) ** 2;
          const phase = nx * x + nz * z + 3.65 + 0.38 * Math.sin(0.137 * z + seed);
          // A finite band of incident energy. Points along the crest peel
          // through the reef at different times; the shoulder dies out past the bank.
          const alongCrest = nx * z - nz * x;
          const run = nx * 9.36 * p.length;
          const envelope = clamp((alongCrest + 41) / 25) * clamp((run + 10 - alongCrest) / 20);
          const h =
            p.height *
            envelope *
            (gauss(phase / p.width) - 0.16 * gauss((phase + 8) / 6)) *
            (1 + 0.09 * Math.sin(0.21 * z));
          this.main.h[k] = h;
          this.main.u[k] = h * c * nx;
          this.main.v[k] = h * c * nz;
          for (const q of packets) {
            const a = x - q.x,
              b = z - q.z;
            const along = a * q.vx + b * q.vz,
              across = b * q.vx - a * q.vz;
            const h = p.side * (gauss(along / 2.25) - 0.24 * gauss((along + 5) / 3.8)) * gauss(across / 13);
            this.side.h[k] += h;
            this.side.u[k] += h * q.vx * c;
            this.side.v[k] += h * q.vz * c;
          }
        }
      }
      for (let k = 0; k < size - N; k++) {
        this.cx[k] = ((G * DT) / DX) * 0.5 * (this.depth[k] + this.depth[k + 1]);
        this.cz[k] = ((G * DT) / DX) * 0.5 * (this.depth[k] + this.depth[k + N]);
      }
      this.combine();
      this.previous = this.h.slice();
      this.lastRidge = this.crest.slice();
    }
    advance(dt) {
      this.acc += dt;
      while (this.acc + 1e-9 >= DT) {
        this.previous.set(this.h);
        this.lastRidge.set(this.crest);
        this.main.advance(this);
        this.side.advance(this);
        this.time += DT;
        this.acc -= DT;
        this.combine();
      }
    }
    combine() {
      const { main, side, h, foam, depth } = this;
      for (let k = 0; k < size; k++) h[k] = main.h[k] + side.h[k];
      for (let j = 1; j < M - 1; j++) {
        let peak = 0,
          column = 0;
        for (let i = 1, k = j * N + 1; i < N; i++, k++) {
          const H = h[k];
          if (main.h[k] > peak) {
            peak = main.h[k];
            column = i;
          }
          const slope = Math.hypot(H - h[k - 1], H - h[k - N]) / DX;
          const breaking = Math.max((H / depth[k] - 0.76) * 2, (slope - 0.8) * 1.4);
          const wallFoam = i >= N - 3 ? Math.abs(side.h[k]) * 0.52 : 0;
          foam[k] = Math.min(1, Math.max(foam[k] * 0.967, breaking, wallFoam));
        }
        const k = j * N + column;
        const offset =
          column > 0 && column < N - 1
            ? (0.5 * (main.h[k - 1] - main.h[k + 1])) /
              Math.max(0.00001, 2 * peak - main.h[k - 1] - main.h[k + 1])
            : 0;
        this.crest[j] = X0 + (column - offset) * DX;
      }
    }
    at(a, x, z) {
      const u = clamp((x - X0) / DX, 0, N - 1.0001),
        v = clamp((z - Z0) / DX, 0, M - 1.0001);
      const i = u | 0,
        j = v | 0,
        k = j * N + i,
        f = u - i,
        g = v - j;
      return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + N] * (1 - f) + a[k + N + 1] * f) * g;
    }
    height(x, z) {
      const a = this.at(this.previous, x, z);
      return a + (this.at(this.h, x, z) - a) * clamp(this.acc / DT);
    }
    ridge(z) {
      const v = clamp((z - Z0) / DX, 1, M - 2.001),
        j = v | 0;
      const a = this.lastRidge[j] + (this.lastRidge[j + 1] - this.lastRidge[j]) * (v - j);
      const b = this.crest[j] + (this.crest[j + 1] - this.crest[j]) * (v - j);
      return a + (b - a) * clamp(this.acc / DT);
    }
    // Overturning is a sub-grid closure. SWE alone cannot represent an overhang.
    // The cross-section starts on the back of the measured crest, rises and pitches forward.
    lip(z) {
      const x = this.ridge(z),
        h = this.height(x, z),
        d = this.at(this.depth, x, z);
      const face = (h - this.height(x + 4, z)) / 4;
      const b = clamp((h / d - 0.44) * 1.9) * clamp(face * 2.8);
      const reach = b * this.spot.hollow * (3.1 + 0.27 * h);
      return { x, h, b, reach, fall: reach * (0.53 + 0.15 * Math.sin(z * 1.23 - this.time * 9)) };
    }
    sample(x, z) {
      const y = this.height(x, z),
        q = this.side,
        d = this.at(this.depth, x, z);
      const sx = (this.height(x + 0.44, z) - this.height(x - 0.44, z)) / 0.88;
      const sz = (this.height(x, z + 0.44) - this.height(x, z - 0.44)) / 0.88;
      const ux = (this.at(this.main.u, x, z) + this.at(q.u, x, z)) / d;
      const uz = (this.at(this.main.v, x, z) + this.at(q.v, x, z)) / d;
      const rebound = Math.max(0, Math.min(this.at(q.h, x, z), -this.at(q.u, x, z) / Math.sqrt(G * d)));
      return { y, sx, sz, ux, uz, rebound, white: this.at(this.foam, x, z) };
    }
  }
  const api = { Ocean, spots, clamp, DX, N, M, X0, Z0, WALL };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Surf = api;
})(globalThis);
