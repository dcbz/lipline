(function (root) {
  const { Ocean, spots, clamp, WALL } = typeof module === 'undefined' ? root.Surf : require('./ocean.js');
  function create(key, wave = 0, seed = wave) {
    const sea = new Ocean(key, seed);
    return {
      key,
      wave,
      seed,
      sea,
      spot: sea.spot,
      x: 0,
      z: 0,
      t: 0,
      y: sea.height(0, 0),
      vx: 0,
      speed: 9.36, vz: 9.36,
      bottomDrive: 0, dropCharge: .32, cutback: 0, washDrive:0, lipContact:false, contactHold:0, launchOff:0,
      cutbackPeak: 0, cutbackReady: false, bottomTurn: false,
      closeoutArmed: true, rampType: '', closeout: 0,
      vy: 0,
      lineTarget: clamp(-sea.ridge(0), 1.6, 8.4),
      pitch: 0,
      roll: 0,
      airTrick:'', trickStart:0, trickDuration:0, trickProgress:0,
      trickDone:false, airYaw:0, airPitch:0, airStyle:0, airPop:0,
      air: 0,
      spin: 0,
      angle: 0,
      launch: 0,
      land: 0,
      bank: 0,
      lean: 0,
      railLoad: 0,
      legs: 0, legTap: 0, legHeld: false,
      carveEnergy: 0, surfaceAngle: 0, surfaceOmega: 0,
      surfaceSpinning: false, spinCooldown: 0, spinDirection: 0,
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
      sideArmed: true,
      clearSide: 0,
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
    for (const k of ['land', 'flash', 'cool', 'bank', 'lip', 'legTap', 'spinCooldown']) r[k] = Math.max(0, r[k] - dt);
    r.cue = '';
    r.ramp = -1; r.rampType = '';
    if (r.crash) {
      r.crash += dt;
      return;
    }
    const water = sea.sample(r.x, r.z);
    const lip = sea.lip(r.z);
    const off = r.x - lip.x;
    // The underside of the connected curling section rejoins the riding
    // face at +1.65 m. Keep the board's leading rail on the face, not on
    // the artificial heightfield beneath/above the pitching crest.
    const lipLine=lip.contact;
    r.lipContact=false;
    r.closeout = lip.endFoam || 0;
    r.inTube = off > lipLine-.12 && off < lip.reach && lip.b > 0.20 && lip.h + lip.b * 1.4 > water.y + 0.35 && !r.air;
    r.tube += r.inTube ? dt : 0;
    r.lean += (clamp(c.steer || 0, -1, 1) - r.lean) * dt * 7;
    r.duck += ((c.dive && !r.air ? 1 : 0) - r.duck) * dt * 6;
    if (c.lip) r.lip = r.air ? .55 : .92;
    // A tap gives a brief tuck; holding keeps the fins clear. The spin
    // itself comes from stored carve momentum, not from a trick shortcut.
    const pressed = !!c.legs;
    const legEdge = !!c.legsTap || (pressed && !r.legHeld);
    r.legHeld = pressed;
    if (legEdge) r.legTap = .40;
    const lift = pressed || r.legTap > 0 || r.surfaceSpinning;
    r.legs += ((lift ? 1 : 0) - r.legs) * Math.min(1, dt * 14);
    if (!r.air) {
      const drive = c.up && !c.dive,
        boost = drive && c.boost && r.boost > 0.005;
      r.boost = clamp(r.boost + dt * (boost ? -0.29 : c.boost ? 0 : 0.13));
      // Rail control is in the moving wave's coordinate system. The thumb
      // requests a change of the line, not a force fighting a hidden auto-trim.
      // Let go and the board holds that line relative to the peeling crest.
      const g = 9.81 / (1 + water.sx ** 2 + water.sz ** 2);
      const steer = r.lean;
      const requested = Math.abs(steer) > 0.12 ? steer : (c.back ? -0.62 : c.downFace ? 0.45 : 0);
      // Grounded fins and loaded rails build angular momentum. Lifting
      // the legs reduces the resisting moment from the fins.
      if (!r.surfaceSpinning && r.legs < .55)
        r.carveEnergy += (requested - r.carveEnergy) * Math.min(1, dt * (Math.abs(requested) > .15 ? 5.8 : 3.0));
      if (legEdge && !r.surfaceSpinning && !r.spinCooldown && r.speed > 5.8 &&
          Math.abs(r.carveEnergy) > .29 && off > 1.0 && off < 9.2 && r.duck < .25) {
        r.surfaceSpinning = true;
        r.spinDirection = Math.sign(r.carveEnergy);
        r.surfaceAngle = 0;
        r.surfaceOmega = r.spinDirection * (5.9 + Math.abs(r.carveEnergy) * 2.0 + .07 * (r.speed - 8));
        r.carveEnergy = 0;
        r.legTap = .4;
      }
      if (r.surfaceSpinning) {
        // Heading rotates while the board slides down the line; do not
        // abruptly swing the velocity vector or the chase camera around.
        const drag = .20 + (1-r.legs)*.72;
        r.surfaceOmega *= Math.exp(-drag * dt);
        r.surfaceAngle += r.surfaceOmega * dt;
        if (Math.abs(r.surfaceAngle) >= Math.PI * 2) {
          r.surfaceAngle = r.surfaceOmega = 0;
          r.surfaceSpinning = false;
          r.spinCooldown = .48;
          r.legTap = 0;
          award(r.spinDirection < 0 ? 'FORWARD 360' : 'REVERSE 360', r.inTube ? 420 : 300);
        } else {
          r.cue = '360';
          r.lip = 0;
        }
      }
      const intent = r.surfaceSpinning ? 0 : requested * (1 - .38 * r.legs);
      // Drop-to-bottom energy is retained in the board; pressure on the
      // inside rail redirects that speed up the face/down the line.
      const crestV0=sea.crestRate(r.z,r.vz);
      const descent=Math.max(0,-water.sx*(r.vx-crestV0));
      r.dropCharge=clamp(r.dropCharge+dt*(descent*.85-.19));
      const bottomAmount=clamp((-intent-.18)/.65)*clamp((off-lipLine+.35)/1.15)*clamp((9.6-off)/1.5);
      const bend=bottomAmount*(.54+.46*r.dropCharge);
      r.bottomDrive += (bend-r.bottomDrive)*Math.min(1,dt*(bend>r.bottomDrive?7:2.2));
      if(bend>.2)r.dropCharge=Math.max(0,r.dropCharge-dt*.35);
      r.bottomTurn=r.bottomDrive>.23;
      // The opposite rail turns back toward the broken pocket. A light
      // adjustment still trims; a committed outside carve bends the actual
      // velocity around, then release/inside rail brings it back downline.
      const cutIntent=!r.surfaceSpinning&&intent>.68&&off<8.2&&
        (off<5.7||r.cutbackReady||r.cutback>.12);
      if(r.bottomDrive>.28)r.cutbackReady=true;
      r.cutback += ((cutIntent?clamp((intent-.57)/.43):0)-r.cutback)*Math.min(1,dt*(cutIntent?5.8:5));
      r.cutbackPeak=Math.max(r.cutbackPeak,r.cutback);
      if(!cutIntent && r.cutback<.12 && r.cutbackPeak>.56){
        award('CUTBACK',160);r.cutbackPeak=0;r.cutbackReady=false;
      }
      const commitUp=clamp((-intent-.32)/.57);
      // Committed bottom turn requests real relative motion up the face;
      // don't slow the final climb just when the board approaches the lip.
      const railRate=3.55+r.bottomDrive*3.2+commitUp*2.8+r.cutback*1.75;
      r.lineTarget=clamp(r.lineTarget+intent*railRate*dt,lipLine+.015,10.3);
      // The loaded rail is what keeps a bodyboarder at the top. When
      // pressure is released without a queued launch, gravity brings the
      // board back under the open hollow instead of parking on the lip.
      if(intent>-.20&&r.lip<=0&&!r.surfaceSpinning&&r.lineTarget<lipLine+.85)
        r.lineTarget=Math.min(lipLine+.85,r.lineTarget+dt*2.8);
      // Pose/rail load is separate from thumb position, so climbing with the
      // vertical control still shows the shoulder and elbow weighting the rail.
      const load = clamp(intent * 0.75 + (r.lineTarget - off) * 0.20, -1, 1);
      r.railLoad += (load - r.railLoad) * Math.min(1, dt * 9);
      // Oblique sidewash retains positive along-wall transport after
      // reflection. Capture that energy into down-line speed before the peak.
      const ahead=sea.sample(r.x+r.vx*.12,r.z+Math.max(0,r.vz)*.17);
      const positiveFlow=Math.max(0,water.sideUz,ahead.sideUz);
      const reflect=Math.max(water.rebound,ahead.rebound);
      const washTarget=clamp(positiveFlow*.85+reflect*.43)*clamp(reflect/.22)*(1-r.cutback);
      r.washDrive+=(washTarget-r.washDrive)*Math.min(1,dt*(washTarget>r.washDrive?6:2.8));
      const targetSpeed = 9.36 + r.washDrive*1.65 + (drive ? 0.23 : 0) + (boost ? 0.66 : 0) + r.bottomDrive*4.55 + Math.min(.65,descent*.35) - r.cutback*1.1
        - r.duck * 3.1 - Math.abs(steer) * .55 - (r.surfaceSpinning ? .72 : 0) + .12*r.legs;
      const az = (targetSpeed - r.speed) * 2.65 - g * water.sz * 0.23;
      r.speed = clamp(r.speed + az * dt, 0, 13.4);
      const vzTarget=r.speed*(1-1.32*r.cutback);
      r.vz += (vzTarget-r.vz)*Math.min(1,dt*8);
      const crestV = sea.crestRate(r.z, r.vz);
      const relativeV=clamp((r.lineTarget-off)*(4.1+r.bottomDrive*2.4)+intent*(1.1+r.bottomDrive*1.4+r.cutback*.7+commitUp*1.5),-7.6,5.6);
      const desiredVx=crestV+relativeV;
      const ax = (desiredVx - r.vx) * (7.4+4.0*r.bottomDrive+2*r.cutback) - g * water.sx * 0.12 + 0.07 * water.ux;
      r.vx = clamp(r.vx + ax * dt, -10.0, 7.3);
      // Read the approaching water at board and nose, including the opposing current.
      const nose = sea.sample(r.x + r.vx * 0.17, r.z + r.vz * 0.17);
      const impulse = Math.max(nose.rebound, water.rebound);
      const climbing = nose.y - water.y;
      const nextLip=sea.lip(r.z+Math.max(0,r.vz)*.14);
      const collision=Math.max(lip.wedge,nextLip.wedge);
      // The same broad crest cannot repeatedly fire a new aerial after
      // touching down. Re-arm only after exiting the reflected wave.
      if (!r.sideArmed) {
        r.clearSide = impulse < .17 && collision < .16 ? r.clearSide + dt : 0;
        if (r.clearSide > .43) r.sideArmed = true;
      }
      // A reflected packet must actually merge with the peeling main crest.
      // The lip profile below shares the same collision measure as the mesh.
      const endSection=Math.max(lip.closeout,nextLip.closeout);
      const endRamp=r.closeoutArmed&&endSection>.23&&lip.endFoam<.78;
      const sideRamp=r.sideArmed&&r.closeoutArmed&&lip.endFoam<.60&&(impulse>.13||collision>.18);
      const nearCrest=off<lipLine+.30;
      const intendedClimb=intent<-.35&&!r.surfaceSpinning;
      const wantCrest=intendedClimb||(!r.surfaceSpinning&&r.bottomDrive>.22&&r.lineTarget<lipLine+1.18);
      const impactOff=r.x+r.vx*dt-sea.ridge(r.z+r.vz*dt);
      const touchingLip=lip.h>.55&&lip.b>.15&&wantCrest&&
        (nearCrest||impactOff<lipLine+.21)&&r.lineTarget<lipLine+.55;
      r.lipContact=touchingLip;
      if(touchingLip)r.contactHold+=dt;else r.contactHold=Math.max(0,r.contactHold-dt*4);
      const ordinaryLip=touchingLip&&r.closeout<.8;
      if(!r.surfaceSpinning&&(sideRamp||endRamp||ordinaryLip)&&r.speed>6&&r.duck<.4&&!r.cool&&off>=lipLine-.15&&off<9){
        const towardLip=clamp(-(r.vx-crestV)*.24)+r.bottomDrive*.65;
        // A sidewash can be a separate rising shoulder; the main pitching
        // lip itself must be approached. Buffer LIP through the bottom turn.
        const distanceOK=off<Math.max(5.35,lip.reach+1.85)+(endRamp?.65:0);
        const power=endRamp?Math.max(.48,endSection):sideRamp?Math.max(impulse,collision*.77):Math.max(.18,lip.b*.46);
        const sectionReady=distanceOK&&(endRamp?endSection>.38:sideRamp&&(power>.39||(power>.29&&r.speed>10.1)));
        r.ramp=(touchingLip||sectionReady)?1:-1;
        r.rampType=endRamp?'closeout':sideRamp?'wedge':'lip';
        r.cue=touchingLip?'LIP CONTACT!':r.ramp>=0?(endRamp?'CLOSEOUT LIP!':'HIT THE WEDGE!'):(intendedClimb?'DRIVE UP TO LIP':'WEDGE APPROACHING');
        // If actively bottom-turning, don't fire an air while still on the
        // flats just because the section is nearby. Contact is the trigger.
        const committed=r.lip>0&&r.ramp>=0&&(!wantCrest||touchingLip||endRamp);
        if(committed){
          const rise=clamp(water.st+water.sx*r.vx+water.sz*r.vz,-2,4);
          const ramp=endRamp?clamp(.68+power*.22+towardLip*.13,.68,.91):clamp(.44+power*.40+towardLip*.19,.44,.90);
          const y=touchingLip?Math.max(water.y,sea.height(lip.x+lipLine,r.z)):water.y;
          r.y=y+.045;
          r.launchOff=off;r.fromLip=touchingLip;
          r.launch=r.vy=clamp(r.speed*ramp+Math.max(0,rise)*.25+Math.max(0,climbing)*.85,3.0,touchingLip?8.45:endRamp?8.35:8.15);
          r.air=.001;
          r.vz=Math.max(5.8,r.vz);
          r.vx=clamp(1.05+power*1.5+r.bottomDrive*.65+Math.max(0,r.vx)*.16,1.05,2.95);
          r.launchVx=r.vx;
          r.airTrick='';r.trickStart=r.trickProgress=0;r.trickDone=false;
          r.airYaw=r.airPitch=r.airStyle=r.airPop=0;
          if(sideRamp){r.sideArmed=false;r.clearSide=0;}
          if(endRamp)r.closeoutArmed=false;
          r.airType=endRamp?'closeout':sideRamp?'wedge':'lip';
          r.contactHold=0;r.lip=0;r.flash=0;r.cue='';r.roll=0;r.ramp=-1;
        }
      } else if (r.lip > 0 && r.lip < 0.08 && !r.cool && r.duck < 0.4) {
        r.bank = 0.5;
        r.cool = 0.84;
        r.lip = 0;
        r.lineTarget = clamp(r.lineTarget + (off > 5 ? -0.65 : 0.65), 0.65, 10.3);
        if (Math.abs(r.lean) > 0.38) award('SLASH', 120);
      }
      const lost = (r.closeout<.8&&(off < lipLine-.18 || off > 10)) || r.speed < 4.6 || r.x > WALL - 1;
      r.danger = clamp(r.danger + dt * (lost ? 1.65 : -2.3));
      if (!r.cue && r.washDrive>.26) r.cue='SIDEWASH DRIVE';
      if (!r.cue && r.bottomTurn) r.cue='BOTTOM TURN';
      if (!r.cue && r.cutback>.35) r.cue='CUTBACK';
      if (!r.cue && !r.surfaceSpinning && !r.spinCooldown && Math.abs(r.carveEnergy) > .29 && r.speed > 5.8) r.cue = 'LIFT FINS TO SPIN';
      if (r.danger > 0.05) r.cue = off > 5 ? '←  CUT BACK' : 'DRIVE OUT  →';
      if (r.danger >= 1 || r.contactHold>.72 || r.x > WALL - 0.55) {
        r.crash = 0.01;
        return;
      }
    } else {
      r.railLoad *= Math.exp(-dt * 3);
      r.bottomDrive*=Math.exp(-dt*2);r.cutback*=Math.exp(-dt*4);
      r.washDrive*=Math.exp(-dt*2);
      r.vz += (r.speed-r.vz)*dt*1.8;
      // Shoreward release is not overwritten with an up-face correction.
      // The stick can trim the trajectory but most motion is ballistic.
      r.vx += (r.lean*.80-r.vx*.43)*dt;
      if((r.lip||legEdge||c.airTrick) && r.air>.045 && !r.airTrick){
        const remaining=(r.vy+Math.sqrt(Math.max(0,r.vy*r.vy+19.62*Math.max(0,r.height))))/9.81;
        if(remaining>.53 && r.vy>-.9){
          // Neutral LIP: invert. Horizontal LIP: yaw 360. Up+LIP or FINS:
          // true longitudinal barrel roll. Explicit buttons may choose too.
          const steerInput=Number(c.steer)||0;
          const trick=c.airTrick || (legEdge||c.downFace?'roll':steerInput<-.32?'forward':steerInput>.32?'reverse':'invert');
          if(['invert','forward','reverse','roll'].includes(trick)){
            r.airTrick=trick;
            r.roll=r.trickStart=r.air;
            const desired=trick==='invert'?.85:trick==='roll'?.79:.84;
            r.trickDuration=Math.min(desired,remaining*.83);
            r.trickDone=false;r.trickProgress=0;r.lip=0;
            r.entryRoll=r.angle;r.entryYaw=r.airYaw;r.entryPitch=r.airPitch;
          }
        } else {r.lip=0;}
      }
      if(r.airTrick)r.cue=({invert:'INVERT',forward:'AIR FORWARD 360',reverse:'AIR REVERSE 360',roll:'BARREL ROLL'})[r.airTrick];
      else r.cue='CHOOSE AIR TRICK';
    }
    r.x += r.vx * dt;
    r.z += r.vz * dt;
    // Resolve the moving crest contact every physics tick. A prone board
    // cannot travel across the roof of the barrel: either ride the highline,
    // release into the air, or be caught by the pitching lip.
    if(!r.air && !r.crash){
      const next=sea.lip(r.z),limit=next.x+next.contact;
      if(r.x<limit){
        r.x=limit;
        r.vx=Math.max(r.vx,sea.crestRate(r.z,r.vz));
        r.lineTarget=Math.max(r.lineTarget,next.contact);
      }
    }
    const surface = sea.height(r.x, r.z);
    r.surface = surface;
    if (r.air) {
      r.y += r.vy * dt - 4.905 * dt * dt;
      r.vy -= 9.81 * dt;
      r.air += dt;
      r.height = Math.max(0, r.y - surface);
      const phase=clamp(r.air/Math.max(.25,2*r.launch/9.81));
      const recover=r.vy<0?clamp(r.height/.65):1;
      // Natural launch banks away from the wave even without a trick.
      // Recover before touching the water so the board slick lands down.
      const pop=Math.sin(Math.PI*phase)*recover;
      r.airPop=pop;
      r.angle=pop*1.86;
      r.airYaw=pop*.22;r.airPitch=pop*.22;r.airStyle=pop*.32;
      if(r.airTrick){
        const p=clamp((r.air-r.trickStart)/r.trickDuration);
        const eased=p*p*(3-2*p), arc=Math.pow(Math.sin(Math.PI*p),.82);
        r.trickProgress=p;r.trickDone=p>=1;
        if(r.airTrick==='invert'){
          // A real invert is a layback: expose the slick to the sky, split fins,
          // then pull the board back under the chest. Not a complete roll.
          r.angle=2.77*arc + pop*.16*(1-arc);
          r.airYaw=.32*arc;r.airPitch=.28*arc;
          r.airStyle=arc;
        }else if(r.airTrick==='roll'){
          r.angle=2*Math.PI*eased;
          r.airYaw=.12*arc;r.airPitch=.16*arc;r.airStyle=.27+.35*arc;
        }else{
          r.airYaw=(r.airTrick==='forward'?-1:1)*2*Math.PI*eased;
          r.angle=.49*arc; r.airPitch=.20*arc;r.airStyle=.4+.18*arc;
        }
        // Continuous transition from the lip's natural bank into the
        // selected trick, rather than snapping the board back at press.
        const entry=clamp(p/.22), entryWeight=1-entry*entry*(3-2*entry);
        r.angle=r.angle*(1-entryWeight)+(r.entryRoll||0)*entryWeight;
        r.airYaw=r.airYaw*(1-entryWeight)+(r.entryYaw||0)*entryWeight;
        r.airPitch=r.airPitch*(1-entryWeight)+(r.entryPitch||0)*entryWeight;
        if(r.trickDone){r.angle=0;r.airYaw=0;r.airPitch=0;r.airStyle=0;}
      }
      if (r.y <= surface) {
        const landing = sea.sample(r.x, r.z);
        const landingOff = r.x - sea.ridge(r.z);
        const impact = landing.st + landing.sx * r.vx + landing.sz * r.vz - r.vy;
        if (r.air < 0.18) {
          // The board never cleared the lip; stay on the face, don't tunnel
          // beneath the surface or award a zero-length aerial.
          r.y = surface;
          r.height = r.air = r.roll = r.angle = r.vy = r.airPitch = r.airYaw = r.airStyle = r.airPop = 0;
          r.airTrick='';r.trickDone=false;
          r.cool = 0.25;
          r.lineTarget = clamp(landingOff, 0.8, 9.8);
          return;
        }
        const foamLanding=r.airType==='closeout'&&sea.lip(r.z).endFoam>.45&&r.x<WALL-.8;
        if (impact > 14.0 || (Math.cos(r.angle) < .25 || Math.cos(r.airYaw)<.30 || Math.cos(r.airPitch)<.30) || (!foamLanding&&(landingOff < sea.lip(r.z).contact-.18 || landingOff > 11))) {
          r.crash = 0.01;
          return;
        }
        const completed=r.airTrick&&r.trickDone;
        const name=completed?({invert:'INVERT',forward:'AIR FORWARD 360',reverse:'AIR REVERSE 360',roll:'BARREL ROLL'})[r.airTrick]:(r.airType==='closeout'?'AIR':r.airType==='lip'?'LIP AIR':'WEDGE AIR');
        const points=completed?({invert:440,forward:460,reverse:480,roll:410})[r.airTrick]:0;
        award((r.airType==='closeout'?'CLOSEOUT ':'')+name,Math.round(r.air*410)+points);
        r.y = surface;
        r.lineTarget = clamp(landingOff,sea.lip(r.z).contact,foamLanding?9.7:6.05);
        r.vx*=.45;
        r.height = r.air = r.roll = r.angle = r.vy = r.airPitch = r.airYaw = r.airStyle = r.airPop = 0;
          r.airTrick='';r.trickDone=false;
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
