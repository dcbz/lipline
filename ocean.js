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
  const ss=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
  const field = () => new Float32Array(size);
  const spots = {
    right: { length: 13, height: 2.30, width: 3.40, depth: 4.28, periods: [7.35], side: 1.25, hollow: 0.85 },
    slab: { length: 10, height: 2.55, width: 3.03, depth: 3.95, periods: [5.55], side: 1.40, hollow: 1.50 },
    wedge: { length: 12, height: 2.48, width: 3.26, depth: 4.16, periods: [4.5, 8.9], side: 1.55, hollow: 1 },
  };
  // Each ride is a new, deterministic swell realization on the same break.
  // Perturb physical inputs, not scripted ramps: packet timing, direction,
  // amplitude, packet width and shallow bank geometry all affect the solver.
  function waveProfile(key, seed = 0) {
    const base=spots[key],p={...base,periods:[...base.periods]};
    if(key!=='wedge'||seed===0)return p; // canonical reference ride for regressions
    let n=(Number(seed)>>>0)||1;
    const rand=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
    const range=(a,b)=>a+(b-a)*rand();
    p.height*=range(.95,1.07);p.width*=range(.95,1.07);
    p.depth*=range(.985,1.015);p.side*=range(.92,1.08);p.hollow*=range(.94,1.06);
    p.periods=[range(3.95,4.98),range(8.05,9.35)];
    p.packetGain=[range(.90,1.09),range(.90,1.09)];
    p.packetWidth=[range(2.60,3.08),range(2.60,3.08)];
    p.packetBreadth=[range(27,34),range(27,34)];
    p.packetAngle=[range(-.028,.028),range(-.028,.028)];
    p.peel=range(.986,1.014);
    p.bank=p.periods.map(t=>({z:t*9.36+range(-7,7),width:range(7,13),depth:range(.08,.24)}));
    p.phase=range(0,Math.PI*2);p.mod=range(.055,.105);
    return p;
  }
  class Wave {
    constructor() {
      this.h = field();
      this.u = field();
      this.v = field();
    }
    // h at cell centres. u,v are depth-integrated transports at the east/north faces.
    advance(sea) {
      const { h, u, v } = this,
        { cx, cz, damp, breakingLoss } = sea;
      const k = DT / DX;
      for (let j = 0; j < M - 1; j++) {
        const end = (j + 1) * N;
        for (let i = j * N; i < end; i++) {
          // A shared surf-zone loss acts on both fields' transports, not a visual
          // foam-only mask. Limit the momentum sink per step for stability.
          const lossX = 1 - Math.min(0.14, DT * 3.2 * 0.5 * (breakingLoss[i] + breakingLoss[i + 1]));
          const lossZ = 1 - Math.min(0.14, DT * 3.2 * 0.5 * (breakingLoss[i] + breakingLoss[i + N]));
          u[i] = (u[i] - cx[i] * (h[i + 1] - h[i])) * damp[i] * lossX;
          v[i] = (v[i] - cz[i] * (h[i + N] - h[i])) * damp[i] * lossZ;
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
      const p = (this.spot = waveProfile(key,seed));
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
      this.foamPrev = field();
      this.breakingLoss = field();
      this.crest = new Float32Array(M);
      this.crestStrength = new Float32Array(M);
      this.lastStrength = new Float32Array(M);
      this.crestSmooth = new Float32Array(M);
      this.wall = wall;
      const c = Math.sqrt(G * p.depth),
        nz = c / (9.36*(p.peel||1)) + 0.007 * Math.sin(seed * 7),
        nx = Math.sqrt(1 - nz * nz);
      // Set the initial swell and finite, oblique side packets once. No timed
      // forces or replayed ramps: their subsequent paths follow the depth grid.
      const packets = p.periods.map((s, i) => {
        const t = s + 0.34 * Math.sin(seed * 2.4 + i * 0.7);
        // Incoming wave travels diagonally along the wall; reflection reverses
        // its normal component but retains the along-wall motion. It crosses
        // the main swell instead of running back directly against it.
        const vz = 0.43 + 0.025 * Math.sin(seed * 1.3 + i) + (p.packetAngle?.[i]||0),
          vx = Math.sqrt(1 - vz * vz);
        return { vx, vz, x: 2 * WALL + 2.8 - vx * c * t, z: (9.36 - vz * c) * t, gain:p.packetGain?.[i]||1, width:p.packetWidth?.[i]||2.85, breadth:p.packetBreadth?.[i]||31 };
      });
      for (let j = 0; j < M; j++) {
        const z = Z0 + j * DX;
        for (let i = 0; i < N; i++) {
          const x = X0 + i * DX,
            k = i + N * j;
          const reef = gauss((x + 3 + 2 * Math.sin(z * 0.13 + seed)) / 6);
          const channel = 0.5 + 0.5 * Math.sin(z * 0.19 + seed);
          this.depth[k] =
            p.depth - (key === 'slab' ? 1.46 : 0.84) * reef * channel + 0.23 * Math.sin(z * 0.075 + x * 0.09)
            - .35 * gauss((z-(p.length-1.2)*9.36)/13) * gauss((x+5)/23)
            - (p.bank||[]).reduce((sum,b)=>sum+b.depth*gauss((z-b.z)/b.width)*gauss((x+5)/12),0);
          const edge = Math.min(i, j, M - 1 - j, wall ? N : N - 1 - i);
          this.damp[k] = 0.99986 - 0.13 * clamp(1 - edge / 16) ** 2;
          const phase = nx * x + nz * z + 3.65 + 0.38 * Math.sin(0.137 * z + seed);
          // A finite band of incident energy. Points along the crest peel
          // through the reef at different times; the shoulder dies out past the bank.
          const alongCrest = nx * z - nz * x;
          const run = nx * 9.36 * p.length;
          const envelope = clamp((alongCrest + 41) / 25) * clamp((run + 25 - alongCrest) / 22);
          const h =
            p.height *
            envelope *
            (gauss(phase / p.width) - 0.16 * gauss((phase + 8) / 6)) *
            (1 + (p.mod??.09) * Math.sin(0.21 * z+(p.phase||0)));
          this.main.h[k] = h;
          this.main.u[k] = h * c * nx;
          this.main.v[k] = h * c * nz;
          for (const q of packets) {
            const a = x - q.x,
              b = z - q.z;
            const along = a * q.vx + b * q.vz,
              across = b * q.vx - a * q.vz;
            const h = p.side*q.gain * (gauss(along / q.width) - 0.24 * gauss((along + 5) / 3.8)) * gauss(across / q.breadth);
            this.side.h[k] += h;
            this.side.u[k] += h * q.vx * c;
            this.side.v[k] += h * q.vz * c;
            // An even image of the incident packet represents the portion
            // already reflected at t=0; subsequently the wall evolves both
            // parts with zero normal flux. No image with absorbing boundary.
            if(wall){
              const mirror=x-(2*WALL-q.x);
              const al=-mirror*q.vx+b*q.vz, ac=-b*q.vx-mirror*q.vz;
              const reflected=p.side*q.gain*(gauss(al/q.width)-.24*gauss((al+5)/3.8))*gauss(ac/q.breadth);
              this.side.h[k]+=reflected;
              this.side.u[k]-=reflected*q.vx*c;
              this.side.v[k]+=reflected*q.vz*c;
            }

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
        this.lastStrength.set(this.crestStrength);
        this.main.advance(this);
        this.side.advance(this);
        this.time += DT;
        this.acc -= DT;
        this.combine();
      }
    }
    combine() {
      const { main, side, h, foam, depth, breakingLoss } = this;
      const oldFoam=this.foamPrev;oldFoam.set(foam);
      for(let k=0;k<size;k++){
        // Small bounded nonlinear crest sharpening on offshore-directed
        // reflected energy: the ramp height is shared by render and rider,
        // instead of a disconnected visual ridge. Transports still evolve
        // with the shallow-water solver.
        const reflected=side.h[k]>.15&&side.u[k]<0?Math.min(side.h[k],-side.u[k]/Math.sqrt(G*depth[k])):0;
        h[k]=main.h[k]+side.h[k]+.24*ss(.15,.98,reflected);
      }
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
          const breaking = Math.max((H / depth[k] - 0.55) * 1.9, (slope - 0.65) * 1.25);
          const loss = clamp(breaking, 0, 1.6);
          breakingLoss[k] = Math.max(breakingLoss[k] * 0.90, loss);
          const wallFoam = i >= N - 3 ? Math.abs(side.h[k]) * 0.52 : 0;
          // Advect residual aerated water with the measured transports.
          // Upwind fractions are bounded and the foam persists after the
          // crest moves away, leaving a real washed-out flat.
          const fx=clamp((main.u[k]+side.u[k])*DT/(DX*depth[k]),-.42,.42);
          const fz=clamp((main.v[k]+side.v[k])*DT/(DX*depth[k]),-.42,.42);
          const kx=fx>0?k-1:(i<N-1?k+1:k),kz=fz>0?k-N:k+N;
          const adv=(1-Math.abs(fx)-Math.abs(fz))*oldFoam[k]+Math.abs(fx)*oldFoam[kx]+Math.abs(fz)*oldFoam[kz];
          foam[k]=Math.min(1,Math.max(adv*.986,breaking,wallFoam));
        }
        const k = j * N + column;
        const offset =
          column > 0 && column < N - 1
            ? (0.5 * (main.h[k - 1] - main.h[k + 1])) /
              Math.max(0.00001, 2 * peak - main.h[k - 1] - main.h[k + 1])
            : 0;
        let ridgeX = X0 + (column - clamp(offset, -0.5, 0.5)) * DX;
        if (this.previous && this.lastStrength[j] > 0.12 && peak > 0.12)
          ridgeX = this.lastRidge[j] + clamp(ridgeX - this.lastRidge[j], -0.34, 0.34);
        this.crest[j] = ridgeX;
        this.crestStrength[j] = peak;
        // A plunging jet lands shoreward of the measured main ridge.
        // Seed a band in the flats from the crest's height/depth and
        // reflected transport, then the normal advection above carries it.
        if(column>0&&column<N-2&&peak>.75){
          const H=h[k],D=depth[k],sidePower=Math.max(0,Math.min(side.h[k],-side.u[k]/Math.sqrt(G*D)));
          const bank=ss(-10,-2,ridgeX)*(1-ss(10,14,ridgeX));
          const plunge=ss(.22,.67,H/D)*bank;
          const energy=clamp(plunge+ss(.15,.95,sidePower)*.56);
          if(energy>.10){
            const jet=clamp(2.3+3.0*plunge+sidePower*.6,2.8,5.2);
            const centre=column+Math.round(jet/DX);
            const min=Math.max(1,centre-3),max=Math.min(N-1,centre+9);
            for(let ii=min;ii<=max;ii++){
              const q=(ii-centre)*DX;
              const source=energy*(.88*gauss(q/2.45)+.27*gauss((q-2.6)/3.2));
              const kk=j*N+ii;foam[kk]=Math.min(1,Math.max(foam[kk],source));
            }
          }
        }
      }
      // Smooth a one-cell jagged ridge before both the mesh and rider sample it.
      this.crestSmooth.set(this.crest);
      for (let j = 2; j < M - 2; j++) {
        if (Math.min(this.crestStrength[j - 1], this.crestStrength[j], this.crestStrength[j + 1]) > 0.12 &&
          Math.abs(this.crestSmooth[j - 1] - this.crestSmooth[j + 1]) < 4) {
          this.crest[j] = this.crestSmooth[j] * 0.5 + (this.crestSmooth[j - 1] + this.crestSmooth[j + 1]) * 0.25;
        }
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
    terminalAge(z){
      // The closeout develops as the peeling packet reaches this row.
      // The +15 m phase accounts for the paddle-in spawn ahead of the
      // canonical crest; a distant terminal bank is initially clear water.
      return this.time*9.36+15-z;
    }
    terminalProgress(z){
      const arrival=ss(-4,6,this.terminalAge(z));
      return arrival<.001?0:arrival*ss(-25,-15,this.ridge(z));
    }
    terminalFoam(x,z){
      if(!this.terminalWall)return 0;
      const terminal=(this.spot.length-2.1)*9.36;
      if(z<=terminal+6||z>=terminal+38)return 0;
      const age=this.terminalAge(z);
      const collapse=this.terminalProgress(z);
      if(collapse<.001)return 0;
      // Aeration begins AT the plunging lip and spreads across the flats,
      // not a pre-existing white strip waiting at a fixed down-line point.
      const origin=this.ridge(z)+3.2,spread=2.8+27*ss(-2,6,age);
      const cross=ss(-30,-13,x)*(1-ss(spread,spread+3.5,Math.abs(x-origin)));
      return collapse*cross*ss(terminal+6,terminal+11.5,z)*(1-ss(terminal+22,terminal+38,z));
    }
    terminalRoller(x,z){
      const foam=this.terminalFoam(x,z);
      if(foam<.001)return 0;
      const terminal=(this.spot.length-2.1)*9.36;
      const front=gauss((z-terminal-12.0)/3.2);
      const lump=.82+.16*Math.sin(x*1.8+z*.53-this.time*4.6)+.09*Math.sin(x*4.9-z*1.7+this.time*7);
      return foam*(.36+1.38*front)*lump;
    }
    // Nonlinear, localized launchable shoulder from the measured
    // reflected transport. This displacement is part of the height
    // sampled by both rider and water mesh, not a jump trigger or a
    // visual-only ramp. No reflected packet means no wedge kicker.
    launchRamp(x,z,ridge=this.ridge(z),heightOnly=false){
      const q=x-ridge;
      if(q<1.05||q>8.4)return heightOnly?0:{height:0,side:0,end:0,energy:0};
      // Every mesh vertex in this row sees the same coherent collision
      // crest. Cache measured row primitives for this solver interpolation
      // instant; do not repeatedly scan the reflected field per vertex.
      if(!this.rampRows||this.rampRows.time!==this.time||this.rampRows.acc!==this.acc)
        this.rampRows={time:this.time,acc:this.acc,rows:new Map()};
      let row=this.rampRows.rows.get(z);
      if(!row){
        const reflected=xx=>{
          const d=Math.max(.4,this.at(this.depth,xx,z));
          return Math.max(0,Math.min(this.at(this.side.h,xx,z),-this.at(this.side.u,xx,z)/Math.sqrt(G*d)));
        };
        // Track the actual offshore-going packet across the crest. Its
        // centre advances obliquely with the wave instead of extruding
        // the same ramp section down every row.
        let total=0,moment=0;
        const rebound=this.wall?Math.max(reflected(ridge+2)*.86,reflected(ridge+4)*.95,reflected(ridge+6),reflected(ridge+7)*.8):0;
        if(this.wall)for(let q=2;q<=9;q+=1){
          const v=reflected(ridge+q),w=v*v*v;
          total+=w;moment+=q*w;
        }
        const packet=total>.002?moment/total:6.35;
        const peak=6.35+.14*clamp((packet-6.35)/2.4,-1,1);
        const overlap=.98+.02*gauss((packet-6.35)/2.5);
        const shoal=ss(-18,-5,ridge)*(1-ss(7.5,13,ridge));
        const energy=ss(.22,.83,rebound)*shoal*overlap;
        const terminal=(this.spot.length-2.1)*9.36,into=z-terminal;
        const crest=Math.max(0,this.at(this.main.h,ridge,z));
        const arrival=ss(.35,1.4,crest)*ss(-22,-12,ridge)*(1-ss(8,13,ridge));
        const endEnergy=2.36*arrival*ss(-3.1,1.2,into)*(1-ss(1.3,6.2,into));
        row={energy,endEnergy,peak};this.rampRows.rows.set(z,row);
      }
      // Continuous cross-face ramp rises toward the actual lip; then
      // the terminal bank raises a separate short final section.
      // A short reflected shoulder on the shoreward side of the
      // hollow, separate from the inner trim line. A rider can choose
      // to cross toward it rather than having it fill the tube floor.
      const peak=row.peak;
      const side=1.94*row.energy*gauss((q-peak)/1.12)*ss(5.35,5.90,q)*(1-ss(7.5,8.4,q));
      const end=row.endEnergy*gauss((q-4.4)/2.55)*ss(1.05,1.65,q)*(1-ss(6.6,8.4,q));
      return heightOnly?side+end:{height:side+end,side,end,energy:row.energy,peak};
    }
    height(x,z){const base=this.heightBase(x,z);return this.liquidFloor?this.liquidFloor(x,z,base):base;}
    heightUnderVolume(x,z){const base=this.heightBase(x,z);return this.liquidUnder?this.liquidUnder(x,z,base):base;}
    heightBase(x,z) {
      const a=this.at(this.previous,x,z),h=a+(this.at(this.h,x,z)-a)*clamp(this.acc/DT)+this.terminalRoller(x,z);
      // Nonlinear shoaling closure on the shoreward FACE, not a decorative
      // lift of the mesh. Preserve the reflected shoulder and crest height.
      // The board and rendering sample this same steeper front face.
      const ridge=this.ridge(z),q=x-ridge;
      if(q<=.24||q>=8.4)return h;
      const shoal=ss(-17,-5,ridge)*(1-ss(8,13,ridge));
      if(shoal<.005)return h+this.launchRamp(x,z,ridge,true);
      const main=Math.max(0,this.at(this.main.h,x,z));
      const compression=.64*shoal*ss(.92,3.10,q)*(1-ss(4.8,8.4,q));
      return h-main*compression+this.launchRamp(x,z,ridge,true);
    }
    ridge(z) {
      const v = clamp((z - Z0) / DX, 1, M - 2.001),
        j = v | 0;
      const a = this.lastRidge[j] + (this.lastRidge[j + 1] - this.lastRidge[j]) * (v - j);
      const b = this.crest[j] + (this.crest[j + 1] - this.crest[j]) * (v - j);
      return a + (b - a) * clamp(this.acc / DT);
    }
    crestRate(z, speed) {
      const v = clamp((z - Z0) / DX, 1, M - 2.001), j = v | 0, f = v - j;
      const temporal = ((this.crest[j] - this.lastRidge[j]) * (1 - f) + (this.crest[j + 1] - this.lastRidge[j + 1]) * f) / DT;
      const lateral = (this.ridge(z + 0.7) - this.ridge(z - 0.7)) / 1.4;
      return clamp(temporal + lateral * speed, -5.3, 5.3);
    }
    // Overturning is a sub-grid closure. SWE alone cannot represent an overhang.
    // The cross-section starts on the back of the measured crest, rises and pitches forward.
    lip(z,baseOnly=false) {
      const height=(x,z)=>baseOnly?this.heightBase(x,z):this.height(x,z);
      const x = this.ridge(z),
        h = height(x, z),
        d = this.at(this.depth, x, z);
      const face = (h - height(x + 4, z)) / 4;
      const base=clamp((h/d-.22)*2.15)*clamp(face*3.05);
      let side=0;
      // Read the actual offshore-directed reflected transport across the
      // crest and its shoreward face. Its collision closes the lip.
      for(const q of [0,2,4,6]){
        const xx=x+q,depth=this.at(this.depth,xx,z);
        const incoming=Math.max(0,Math.min(this.at(this.side.h,xx,z),-this.at(this.side.u,xx,z)/Math.sqrt(G*depth)));
        side=Math.max(side,incoming);
      }
      const present=ss(.38,1.12,h);
      const wedge=ss(.17,.90,side)*present;
      // The bank at the end of each break steepens the whole remaining
      // crest simultaneously: first a last launchable lip, then a closeout.
      const terminal=(this.spot.length-2.1)*9.36;
      const endFoam=ss(terminal+7,terminal+16,z)*(1-ss(terminal+34,terminal+55,z))*(this.terminalWall?this.terminalProgress(z):1);
      const closeout=ss(terminal-2,terminal+4,z)*(1-.80*endFoam)*Math.max(.58,present);
      const b=clamp(base+wedge*.46+closeout*.48);
      const reach=Math.min(5.1,b*this.spot.hollow*(3.7+.31*h)+wedge*.92+closeout*.72)*(1-.73*endFoam);
      return {x,h,b,reach,wedge,closeout,endFoam,contact:baseOnly?1.76:(this.liquidContact?this.liquidContact(z):1.76),fall:reach*(.53+.15*Math.sin(z*1.23-this.time*9))};
    }
    sample(x, z) {
      const y = this.height(x, z),
        q = this.side,
        d = this.at(this.depth, x, z);
      // When the actual fluid has overturned, don't compute normals or
      // rail force across the discontinuity from the face to its roof.
      const left=this.liquidContact?Math.min(x,Math.max(x-.44,this.ridge(z)+this.liquidContact(z))):x-.44;
      const zplus=z+.44,zminus=z-.44;
      const xp=this.liquidContact?Math.max(x,this.ridge(zplus)+this.liquidContact(zplus)):x;
      const xm=this.liquidContact?Math.max(x,this.ridge(zminus)+this.liquidContact(zminus)):x;
      const sx=(this.height(x+.44,z)-this.height(left,z))/Math.max(.44,x+.44-left);
      const sz=(this.height(xp,zplus)-this.height(xm,zminus))/.88;
      const ux = (this.at(this.main.u, x, z) + this.at(q.u, x, z)) / d;
      const uz = (this.at(this.main.v, x, z) + this.at(q.v, x, z)) / d;
      const rebound = Math.max(0, Math.min(this.at(q.h, x, z), -this.at(q.u, x, z) / Math.sqrt(G * d)));
      const st = (this.at(this.h, x, z) - this.at(this.previous, x, z)) / DT;
      return { y, sx, sz, st, ux, uz, sideUx:this.at(q.u,x,z)/d, sideUz:this.at(q.v,x,z)/d, rebound, white: Math.max(this.at(this.foam, x, z),this.terminalFoam(x,z)) };
    }
  }
  const api = { Ocean, spots, waveProfile, clamp, DX, N, M, X0, Z0, WALL };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Surf = api;
})(globalThis);
