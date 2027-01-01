(function (root) {
  const { Ocean, spots, clamp, WALL } = typeof module === 'undefined' ? root.Surf : require('../ocean.js');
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
      groundRise:0,rampApproach:false,launchDiagnostics:null,closeoutArmed: true, rampType: '', closeout: 0,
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
      surfaceSpinning: false, spinCooldown: 0, spinDirection: 0, backflipRecovery: 0,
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
  // The playable heat begins before the swell catches the rider.
  // create() remains the canonical already-planing fixture for tests/tools.
  function startRide(key, wave=0, seed=wave){
    const r=create(key,wave,seed),sea=r.sea;
    r.fullRide=true;r.phase='paddle';r.phaseTime=0;r.rideTime=0;r.ended=false;
    sea.terminalWall=true;
    r.z=13.5;r.x=sea.ridge(r.z)+11.2;
    r.speed=2.15;r.vz=1.45;r.vx=1.40;r.lineTarget=11.2;r.y=sea.height(r.x,r.z);
    return r;
  }
  function beginWipeout(r,reason){
    if(r.crash)return;
    const surface=r.sea.height(r.x,r.z);
    r.crash=.001;r.phase='wipeout';r.reason=reason;r.inTube=false;r.ramp=-1;
    const yaw=Math.atan2(r.vx,r.vz);
    // Give the light, released board a much larger upward impulse than the
    // body. Both then evolve separately in the moving whitewater.
    r.wipeBoard={x:r.x,y:Math.max(r.y,surface)+.20,z:r.z,
      vx:clamp(r.vx*.30+5.25,3.8,6.3),vy:Math.max(5.6,Math.min(7.5,Math.abs(r.vy)*.35+5.7)),
      vz:r.vz*.68+1.4,rx:-r.airPitch,ry:Math.PI-yaw-r.surfaceAngle-r.airYaw,rz:r.angle,
      wx:3.8,wy:2.5,wz:-5.2};
    r.wipeRot={x:-r.airPitch,y:Math.PI-yaw-r.surfaceAngle-r.airYaw,z:r.angle};
    r.wipeVy=Math.min(-2.0,r.vy*.25-2.6);
    r.air=0;r.airTrick='';r.airStyle=0;r.airYaw=r.airPitch=0;
    r.vx=r.vx*.36+1.4;r.vz=r.vz*.44;
    r.event=reason;r.flash=0;r.cue='WIPEOUT';
  }
  function tumble(r,dt){
    const sea=r.sea,b=r.wipeBoard,t=r.crash;
    r.crash+=dt;r.cue=t>1.85?'RESURFACING':'WIPEOUT';
    if(!b){r.ended=t>2.65;return;}
    // The board is ballistic until buoyancy catches it; it skips and
    // rotates on the turbulent surface rather than teleporting back.
    b.x+=b.vx*dt;b.z+=b.vz*dt;b.y+=b.vy*dt;b.vy-=9.81*dt;
    b.rx+=b.wx*dt;b.ry+=b.wy*dt;b.rz+=b.wz*dt;
    const by=sea.height(b.x,b.z)+.09;
    if(b.y<by+.30&&b.vy<1.2){b.vx*=Math.exp(-dt*4.2);b.vz*=Math.exp(-dt*4.2);b.wx*=Math.exp(-dt*4);b.wy*=Math.exp(-dt*4);b.wz*=Math.exp(-dt*4);}
    if(b.y<by){b.y=by;b.vy=Math.max(.08,-b.vy*.22);}
    b.x=Math.min((sea.shoreLimit?.()??WALL)-.35,b.x);
    const flow=sea.sample(r.x,r.z);
    r.vx+=(Math.max(.5,flow.ux+1.2)-r.vx)*Math.min(1,dt*2.4);
    r.vz+=(Math.max(.1,flow.uz+1.1)-r.vz)*Math.min(1,dt*2.45);
    r.x=Math.min((sea.shoreLimit?.()??WALL)-.35,r.x+r.vx*dt);r.z+=r.vz*dt;
    const y=sea.height(r.x,r.z);
    // A falling rider is pulled down, tumbles under the water, then
    // floats back up. The spring represents drag/buoyancy, not a frozen pose.
    const depth=t<.48?.32+1.10*t/.48:t<1.45?1.42:Math.max(-.08,1.42-(t-1.45)*1.6);
    r.wipeVy+=(y-depth-r.y)*dt*19-r.wipeVy*dt*5.5;
    r.y+=r.wipeVy*dt;
    r.wipeRot.x+=dt*(3.7*Math.exp(-t*.7)+.55)*Math.cos(t*1.3);
    r.wipeRot.y+=dt*1.5*Math.exp(-t*.4);r.wipeRot.z+=dt*(4.3*Math.exp(-t*.65)+.25);
    r.speed=Math.hypot(r.vx,r.vz);r.railLoad*=Math.exp(-dt*5);r.lean=r.railLoad;
    r.duck=0;r.legs=0;
    if(t>2.85)r.ended=true;
  }
  function settleGround(r,dt,surface=r.sea.height(r.x,r.z),foam=false){
    if(!r.sea.cfd){r.y=surface;return;}
    const priorGround=r.cfdGround??r.y;
    r.cfdGround=surface;
    const support=r.sea.rideHeight(r.x,r.z),tracked=r.sea.data?.trackIncident;
    // When the lower contact disappears below the board, physically
    // fall and reacquire it. Never snap downward through empty air.
    // This is an unscored loss of support, not a button-triggered aerial.
    if(!foam&&(r.groundLost||support<r.y-.46)){
      // A falling board must not pass through the roof of an overturning
      // lip. It can lose the rail and fall in open air, but touching the
      // upper lip is a real wipeout, not a barrel or hidden scored ride.
      if(tracked&&r.sea.aperture(r.x,r.z)>.65){
        const roof=r.sea.airHeight(r.x,r.z);
        if(r.y>=roof-.35&&r.y<=roof+.65){beginWipeout(r,'CAUGHT BY THE LIP');return;}
      }
      r.groundLost=true;r.boardVy=Math.min(0,r.boardVy||0)-9.81*dt;r.y+=r.boardVy*dt;
      if(r.y<=support+.05){
        r.groundLost=false;r.boardVy=0;
        // Re-contact is not permission to snap upward when an
        // overturning sheet suddenly replaces the lower surface.
        if(tracked&&support-r.y>.09){
          r.y+=.14;r.submergedContact=(r.submergedContact||0)+dt;
          if(support-r.y>.80){beginWipeout(r,'CAUGHT BY THE LIP');return;}
        }else r.y=support+.05;
      }
      return;
    }
    r.groundLost=false;
    // Narrow-band support response follows the moving recorded skin
    // without snapping the rider vertically at individual samples.
    // Keep the direct loaded-ramp contact for a high-energy launch.
    if(tracked&&!foam&&!r.contactBoost&&(!r.lip||r.sea.aperture(r.x,r.z)>.40)){
      const horizon=.12,prev=r.boardVy||0;
      const h1=r.sea.heightAt(r.x+r.vx*horizon*.5,r.z+r.vz*horizon*.5,horizon*.5);
      const h2=r.sea.heightAt(r.x+r.vx*horizon,r.z+r.vz*horizon,horizon);
      const pathRate=clamp((h2-support)/horizon*.65+(h1-support)/(horizon*.5)*.35,-7,10.5);
      const rate=r.supportRate??pathRate;
      r.supportRate=rate+(pathRate-rate)*Math.min(1,dt*12);
      const spinContact=r.surfaceSpinning&&r.sea.data?.rampControl?.wideLanding&&Math.abs(support-priorGround)<.15&&r.sea.aperture(r.x,r.z)>1.30;
      const desired=clamp(r.supportRate*(spinContact?.92:.65)+(surface-r.y-.04)*(spinContact?42:30),-8,11);
      const v=prev+clamp((desired-prev)*20,spinContact?-70:-55,spinContact?70:55)*dt;
      r.y+=clamp(v*dt,-.14,.14);r.boardVy=v;
      const sub=surface-r.y;const actualLip=r.sea.aperture(r.x,r.z)>.30||r.sea.lip(r.z).closeout>.23||r.sea.terminalFoam(r.x,r.z)>.18;
      r.submergedContact=sub>.34?(r.submergedContact||0)+dt:Math.max(0,(r.submergedContact||0)-dt*3);
      if(sub>(actualLip?.80:1.05)||r.submergedContact>(actualLip?.12:.30)){beginWipeout(r,actualLip?'CAUGHT BY THE LIP':'LOST THE RAIL');return;}
      return;
    }
    r.supportRate=null;
    const desired=clamp((support-r.y)*14,-6,6);
    r.boardVy=(r.boardVy||0)+(desired-(r.boardVy||0))*Math.min(1,dt*16);
    // In whitewater buoyancy can briefly dunk the board rather than
    // snapping its whole body to the top of each turbulent foam crest.
    const next=clamp(r.y+r.boardVy*dt,surface-(foam?.52:.17),surface+(foam?.26:.17));
    if(tracked){
      // Loaded rail on an actual continuous, unbroken rising face: carry
      // the measured support displacement into the contact, rather than
      // letting a slow vertical spring sink the board into the face.
      // The LIP request supplies no height or velocity on flat water.
      const dy=support-priorGround,grip=r.contactBoost&&!foam&&r.sea.aperture(r.x,r.z)<.08&&dy>=-.14&&dy<=.22;
      if(grip){
        const advance=clamp(dy+clamp((priorGround-r.y)*.25,-.03,.04),-.14,.20);
        r.y+=advance;r.boardVy=advance/dt;
      }else r.y+=clamp(next-r.y,-.14,.14);
      const sub=surface-r.y;
      r.submergedContact=sub>.34?(r.submergedContact||0)+dt:Math.max(0,(r.submergedContact||0)-dt*3);
      const actualLip=r.sea.aperture(r.x,r.z)>.30||r.sea.lip(r.z).closeout>.23||r.sea.terminalFoam(r.x,r.z)>.18;
      if(!foam&&(sub>(actualLip?.80:1.05)||r.submergedContact>(actualLip?.12:.30))){beginWipeout(r,actualLip?'CAUGHT BY THE LIP':'LOST THE RAIL');return;}
    }else r.y=next;
  }
  function paddle(r,c,dt){
    const sea=r.sea,l=sea.lip(r.z),water=sea.sample(r.x,r.z),ds=sea.waveScale||1,vs=Math.sqrt(ds);
    r.phaseTime+=dt;
    if(r.phase==='paddle'){
      const drive=c.up?(sea.data?.rampControl?.entryDriveScale??1):0,brake=c.dive;
      r.cue='PADDLE INTO THE WAVE';
      // Fins supply a little forward thrust. GO helps, but neutral still
      // catches a wave, so a new player isn't stranded in a tutorial.
      const vx=brake?.40:1.55+.80*drive, vz=brake?.50:1.75+.70*drive;
      r.vx+=(vx-r.vx)*Math.min(1,dt*3);r.vz+=(vz-r.vz)*Math.min(1,dt*3);
      r.x+=r.vx*dt;r.z+=r.vz*dt;if(sea.data?.wall&&sea.hitsBreakwall(r.x,r.z)){beginWipeout(r,'HIT THE BREAKWALL');return;}settleGround(r,dt);if(r.crash)return;r.speed=Math.hypot(r.vx,r.vz);
      const next=sea.lip(r.z),off=r.x-next.x;
      if(off<4.35*ds&&next.h>.72&&water.sx<-.09&&!brake){
        r.phase='drop';r.phaseTime=0;r.lineTarget=clamp(off,2.9*ds,4.8*ds);r.cue='DROP IN';
      }else if(off<next.contact+.02||r.phaseTime>4.0){beginWipeout(r,'MISSED THE TAKEOFF');}
    }else{
      // Gravity and the moving crest pull the board into planing trim.
      r.cue='DROP IN';
      const off=r.x-l.x,goal=(sea.cfd?8.0*(sea.data?.wall?vs:1+.12*(ds-1)):8.9)+(.35*(c.up?(sea.data?.rampControl?.entryDriveScale??1):0));
      r.vz+=(goal-r.vz)*Math.min(1,dt*5.0);
      const raw=sea.crestRate(r.z,r.vz)+(r.lineTarget-off)*4.8+.34,desired=sea.cfd?clamp(raw,-8.0*vs,11.5*vs):raw;
      r.vx+=(desired-r.vx)*Math.min(1,dt*8);
      r.x+=r.vx*dt;r.z+=r.vz*dt;
      if(sea.data?.wall&&sea.hitsBreakwall(r.x,r.z)){beginWipeout(r,'HIT THE BREAKWALL');return;}
      const crest=sea.lip(r.z);
      if(!sea.cfd)r.x=Math.max(r.x,crest.x+crest.contact+.40);settleGround(r,dt);if(r.crash)return;r.speed=r.vz;
      if(r.phaseTime>(sea.cfd?.30*vs:.65)){r.phase='ride';r.phaseTime=0;r.lineTarget=clamp(r.x-crest.x,crest.contact+.5,7.5*ds);r.cue='RIDE THE WEDGE';r.dropCharge=.58;}
    }
  }
  function runout(r,dt){
    const t=r.phaseTime+=dt;
    r.cue=r.cleanExit?'CLEAN SHOULDER — RIDE OUT':r.outerLanding?'CLEAN AIR — RIDE OUT':'CLOSEOUT — STRAIGHT INTO FOAM';
    // There is no open shoulder after the terminal wall. Lock steering
    // and tricks, carry the rider forward, then let whitewater wash ashore.
    r.vx+=(2.9-r.vx)*Math.min(1,dt*2.8);
    r.vz+=(3.5-r.vz)*Math.min(1,dt*3.4);
    r.x=Math.min((r.sea.shoreLimit?.()??WALL)-.55,r.x+r.vx*dt);r.z+=Math.max(1.8,r.vz)*dt;
    if(r.sea.data?.wall&&r.sea.hitsBreakwall(r.x,r.z)){beginWipeout(r,'HIT THE BREAKWALL');return;}
    settleGround(r,dt,undefined,true);r.speed=Math.hypot(r.vx,r.vz);
    r.railLoad*=Math.exp(-dt*8);r.lean=r.railLoad;r.legs*=Math.exp(-dt*6);
    r.closeout=r.outerLanding||r.cleanExit?r.sea.lip(r.z).endFoam:Math.max(.7,r.sea.lip(r.z).endFoam);
    if(t>1.35){r.ended=true;r.cue='WAVE COMPLETE';}
  }
  function step(r, c, dt) {
    const { sea } = r;
    // The long multi-section recording was calibrated with greater
    // planing drive than the reflected wedge. Keep its existing speed
    // envelope as automatic trim, not a player-operated turbo.
    if(c.trim&&!r.air&&!r.crash&&!c.dive)c={...c,up:true,boost:true};
    sea.advance(dt);
    r.t += dt;
    const award = (s, pts) => {
      r.points += pts;
      r.flash = 0.8;
      r.event = s + '  +' + pts;
    };
    for (const k of ['land', 'flash', 'cool', 'bank', 'lip', 'legTap', 'spinCooldown']) r[k] = Math.max(0, r[k] - dt);
    r.cue = '';
    r.ramp = -1; r.rampType = '';r.rampApproach=false;
    if(r.crash){tumble(r,dt);return;}
    const accessible=sea.data?.sectionRunout&&sea.data?.trackIncident;
    const spinAssist=accessible||!!(sea.data?.trackIncident&&sea.data?.rampControl?.wideLanding);
    // Retain a real player request until a physical opening is reached.
    // The button cannot launch a board before the actual lower-surface ramp.
    if(accessible&&!r.air){
      if(c.dive||c.legsTap||c.legs||c.downFace||c.railAnalog>.22)r.lipQueue=0;
      else if(c.lip||c.lipHeld)r.lipQueue=3.6;
      else r.lipQueue=Math.max(0,(r.lipQueue||0)-dt);
      const override=c.downFace||c.railAnalog>.22||c.steer>.55;
      const ready=r.phase==='ride'&&(r.tube>.075||(!sea.roofAhead(r.x,r.z,r.vx,r.vz)&&r.tube>.5));
      if(r.lipQueue>0&&!override&&!c.dive){
        if(ready){c={...c,lip:!!c.lip||!r.lipQueueActive,lipHeld:true,back:true,railAnalog:Math.min(c.railAnalog??0,-.90)};r.lipQueueActive=true;}
        else{r.lip=0;c={...c,lip:false,lipHeld:false};r.lipQueueActive=false;}
      }else if(override||!r.lipQueue)r.lipQueueActive=false;
    }
    // The larger reflected wedge already has a measured shoulder route.
    // Remember a short lip tap as a held rail request so mobile players
    // need not keep two thumbs on the screen throughout the whole tube.
    if(!accessible&&sea.data?.trackIncident&&sea.data?.rampControl?.wideLanding&&!r.air){
      const cancel=c.dive||c.legsTap||c.legs||c.downFace||c.railAnalog>.22||c.steer>.55;
      if(cancel)r.lipQueue=0;
      else if(c.lip||c.lipHeld)r.lipQueue=5.0;
      else r.lipQueue=Math.max(0,(r.lipQueue||0)-dt);
      if(r.lipQueue>0&&!cancel&&!c.lipHeld)c={...c,lipHeld:true};
    }
    // The board must first catch the swell and settle onto the steepening
    // face. A player holding the controls while paddling should not arm
    // a premature lip release or turn up into the approaching crest.
    // Keep the physical paddle/drop and allow held input after a brief
    // supported planing entry, rather than forcing the player to re-tap.
    // A LIP press is now a loaded-rail request, not a precise two-thumb
    // chord. Neutral LIP turns the board up the actual open face; steering
    // down the face or cutback still overrides it. Holding early buffers
    // the climb through the existing barrel-safety rules.
    if(sea.data?.trackIncident&&!r.air&&!r.crash){
      const down=c.downFace||c.railAnalog>.22||c.steer>.55;
      if(r.phase==='ride'&&down)r.manualPumpSeen=true;
      r.driveSeen=Math.max(0,(r.driveSeen||0)-dt);
      if(c.up&&!down)r.driveSeen=1.3;
      const held=(c.lip||c.lipHeld)&&!down&&!c.dive;
      if(held&&(!r.manualPumpSeen||!c.back&&!(c.railAnalog<-.25)&&!(c.steer<-.25))){
        c={...c,lipHeld:true,back:true,railAnalog:Math.min(c.railAnalog??0,-.90)};
      }
    }
    r.takeoffBuffered=false;
    if(r.fullRide&&sea.data?.trackIncident&&!r.air){
      if(r.phase==='paddle'||r.phase==='drop'){
        r.takeoffBuffered=!!(c.lipHeld||c.lip);
        r.entryDrive=!!c.up&&!(sea.data?.rampControl?.openShoulderHold&&r.takeoffBuffered);
        r.lip=0; c={up:r.entryDrive,dive:!!c.dive};
      }else if(r.phase==='ride'&&r.rideTime<.20){
        r.takeoffBuffered=!!(c.lipHeld||c.lip);
        r.lip=0;c={};
      }else if(r.phase==='ride'&&r.rideTime<.50&&c.up&&(c.lipHeld||c.lip)){
        // With extra paddle/GO thrust, the early face is reached faster.
        // Continue planing into the actual ramp approach instead of
        // spending the loaded rail command on the breaking takeoff lip.
        r.takeoffBuffered=true;
        r.lip=0;c={up:!!r.entryDrive,boost:!!r.entryDrive&&!!c.boost};
      }else if(r.phase==='ride'&&c.lipHeld&&!c.lip&&!(c.back||c.railAnalog<-.25||c.steer<-.25)){
        // Readiness alone must not disable neutral rail/escape support.
        // Keep ordinary trim until the held button is paired with a
        // deliberate climb, including when GO is also being held.
        r.lip=0;c={...c,lipHeld:false};
      }
    }
    // On long-shouldered recordings, the initial barrel is not an air
    // ramp. Buffer a held LIP + climb only until a measured dry shoulder
    // has been continuously reachable. Ordinary rail pumping still works.
    if(sea.data?.rampControl?.openShoulderHold&&!r.air&&r.phase==='ride'){
      const dry=r.tube>.5&&sea.aperture(r.x,r.z)<.3&&sea.terminalFoam(r.x,r.z)<.2&&!sea.roofAhead(r.x,r.z,r.vx,r.vz)&&sea.sample(r.x,r.z).sx<-.22;
      r.dryShoulderTime=dry?(r.dryShoulderTime||0)+dt:0;
      if(r.dryShoulderTime>=((r.pumpEnergy||0)>.08?(sea.data.rampControl.pumpOpenHold??.10):sea.data.rampControl.openShoulderHold))r.dryShoulderReady=true;
      if((c.lipHeld||c.lip)&&(c.back||c.railAnalog<-.25||c.steer<-.25)&&!r.dryShoulderReady){
        r.takeoffBuffered=true;r.lip=0;
        c={legs:c.legs,legsTap:c.legsTap,dive:c.dive};
      }
    }
    if(c.lip)r.lip=r.air?.55:1.85;
    // A release request is armed while held, with grace after letting go.
    // LIP cannot itself supply lift or steer the board: launch still
    // requires physical movement up a measured wave/ramp.
    if(!r.air&&c.lipHeld&&!r.surfaceSpinning&&!r.backflipRecovery)r.lip=Math.max(r.lip,.80);

    if(r.fullRide){
      if(r.ended)return;
      if(r.phase==='paddle'||r.phase==='drop'){paddle(r,c,dt);return;}
      if(r.phase==='wash'){runout(r,dt);return;}
      r.rideTime+=dt;
      const end=sea.cfd?sea.terminalFoam(r.x,r.z):sea.lip(r.z).endFoam;
      const landedFoam=sea.data?.trackIncident&&r.rideTime>1.6&&!r.groundLost&&
        end>.26&&sea.lip(r.z).endFoam>.32&&sea.aperture(r.x,r.z)<.25&&
        Math.abs(r.y-sea.height(r.x,r.z))<.28&&r.vx>=-.35&&!r.lip;
      const hardEnd=r.outerLanded||(sea.cfd&&sea.finished(r.x,r.z))||r.rideTime>r.spot.length+2.4;
      const localEnd=r.closeoutLanded||end>.63||landedFoam;
      let nextShoulder=false;
      if(localEnd&&!hardEnd&&!r.air&&!r.backflipRecovery&&sea.data?.sectionRunout){
        if(!r.sectionLookTime||r.t-r.sectionLookTime>.10){
          r.sectionLookTime=r.t;r.sectionLook=sea.hasReachableShoulder(r.x,r.y,r.z,r.vx,r.vz);
        }
        nextShoulder=!!r.sectionLook;
        if(nextShoulder)r.closeoutLanded=false;
      }
      if(!r.air&&!r.backflipRecovery&&(hardEnd||localEnd&&!nextShoulder)){
        r.outerLanding=!!r.outerLanded;
        // The multi-section recording can finish on a genuinely unbroken
        // diminishing shoulder rather than a closeout. Call that a clean
        // runout, not an invented foam wall; an actual foamy lip still
        // uses the ordinary closeout and wipeout states.
        if(sea.cfd&&sea.data?.sectionRunout&&sea.finished(r.x,r.z)&&
          sea.aperture(r.x,r.z)<.25&&sea.terminalFoam(r.x,r.z)<.30&&
          Math.abs(r.y-sea.height(r.x,r.z))<.50)r.cleanExit=true;
        r.phase='wash';r.phaseTime=0;r.surfaceSpinning=false;r.surfaceAngle=0;r.airStyle=0;r.lip=0;r.inTube=false;
        runout(r,dt);return;
      }
    }
    if(!r.air&&sea.liquidContact&&!sea.cfd){
      const min=sea.ridge(r.z)+sea.liquidContact(r.z);
      if(r.x<min){r.x=min;r.lineTarget=Math.max(r.lineTarget,sea.liquidContact(r.z));r.vx=Math.max(r.vx,sea.crestRate(r.z,r.vz));}
    }
    const water = sea.sample(r.x, r.z);
    const lip = sea.lip(r.z);
    const off = r.x - lip.x;
    // The underside of the connected curling section rejoins the riding
    // face at +1.65 m. Keep the board's leading rail on the face, not on
    // the artificial heightfield beneath/above the pitching crest.
    const lipLine=lip.contact,ds=sea.waveScale||1,vs=Math.sqrt(ds);
    r.lipContact=false;
    r.closeout = lip.endFoam || 0;
    r.inTube = sea.cfd ? !r.air&&sea.tubeAt(r.x,r.z,r.y) : off > lipLine-.12 && off < lip.reach && lip.b > 0.20 && lip.h + lip.b * 1.4 > water.y + 0.35 && !r.air;
    r.tube += r.inTube ? dt : 0;
    r.openBarrel=r.inTube&&(!sea.forwardOpenAt||sea.forwardOpenAt(r.x,r.z));
    r.openTube=(r.openTube||0)+(r.openBarrel?dt:0);
    r.lean += (clamp(c.steer || 0, -1, 1) - r.lean) * dt * 7;
    r.duck += ((c.dive && !r.air ? 1 : 0) - r.duck) * dt * 6;
    // A tap gives a brief tuck; holding keeps the fins clear. The spin
    // itself comes from stored carve momentum, not from a trick shortcut.
    const pressed = !!c.legs;
    const legEdge = !!c.legsTap || (pressed && !r.legHeld);
    r.legHeld = pressed;
    if (legEdge) r.legTap = .40;
    if(spinAssist){if(legEdge)r.spinRequest=.72;else r.spinRequest=Math.max(0,(r.spinRequest||0)-dt);}
    const lift = pressed || r.legTap > 0 || r.surfaceSpinning;
    r.legs += ((lift ? 1 : 0) - r.legs) * Math.min(1, dt * 14);
    if (!r.air) {
      const backwardRecovery=r.backflipRecovery>0;
      const drive = c.up && !c.dive&&!(spinAssist&&r.surfaceSpinning),
        boost = drive && c.boost && r.boost > 0.005;
      r.boost = clamp(r.boost + dt * (boost ? -0.29 : c.boost ? 0 : 0.13));
      // Rail control is in the moving wave's coordinate system. The thumb
      // requests a change of the line, not a force fighting a hidden auto-trim.
      // Let go and the board holds that line relative to the peeling crest.
      const g = 9.81 / (1 + water.sx ** 2 + water.sz ** 2);
      const steer = r.lean;
      let requested = Math.abs(steer) > 0.12 ? steer : (sea.cfd&&c.railAnalog!=null?c.railAnalog:c.back ? -0.90 : c.downFace ? 0.50 : 0);
      // The vertical rail command remains meaningful on diagonal
      // touch drags. A deliberate loaded up-face carve has a wider
      // analog sweet spot, without changing ordinary trim.
      if(sea.data?.trackIncident&&r.lip>0&&(c.lipHeld||c.lip)&&c.railAnalog<-.25)
        requested=Math.min(requested,c.railAnalog);
      if(sea.data?.trackIncident&&r.lip>0&&(c.lipHeld||c.lip)&&requested<-.25)
        requested=-Math.max(-requested,.90*clamp((-requested-.25)/.34));
      // Grounded fins and loaded rails build angular momentum. Lifting
      // the legs reduces the resisting moment from the fins.
      if (!r.surfaceSpinning && (r.legs < .55||spinAssist&&r.spinRequest>0&&Math.abs(requested)>.22))
        r.carveEnergy += (requested - r.carveEnergy) * Math.min(1, dt * (Math.abs(requested) > .15 ? 5.8 : 3.0));
      if ((legEdge||spinAssist&&r.spinRequest>0) && !r.surfaceSpinning && !r.spinCooldown && r.speed > 5.8 &&
          Math.abs(r.carveEnergy) > (spinAssist?.20:.29) && off > (spinAssist?-.1:1.0) && off < (spinAssist?9.2*ds:9.2) && r.duck < .25) {
        r.surfaceSpinning = true;
        r.spinDirection = Math.sign(r.carveEnergy);
        r.surfaceAngle = 0;
        r.surfaceOmega = r.spinDirection * ((spinAssist?7.2:5.9) + Math.abs(r.carveEnergy) * (spinAssist?2.4:2.0) + .07 * (r.speed - 8));
        if(spinAssist)r.spinRequest=0;
        r.carveEnergy = 0;
        r.legTap = .4;
      }
      if(r.backflipRecovery>0){
        // The backward landing continues sliding on the rail. Rotate the
        // remaining 180 degrees on the water, not by teleporting the yaw.
        r.backflipRecovery=Math.max(0,r.backflipRecovery-dt);
        const p=clamp(1-r.backflipRecovery/.48),ease=p*p*(3-2*p);
        r.surfaceAngle=Math.PI*(1-ease);r.cue='180 RECOVERY';r.lip=0;
        if(r.backflipRecovery<=0){
          r.surfaceAngle=0;r.surfaceSpinning=false;r.spinCooldown=.38;
          award('BACKFLIP 180',180);
        }
      }else if (r.surfaceSpinning) {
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
      // Fine trim is gentler inside the larger hollow; a committed
      // held rail, GO or armed launch retains the full carve authority.
      r.railHold=Math.abs(requested)>.62?(r.railHold||0)+dt:0;
      const fineGain=sea.data?.swell==='aframe'?.40:.55;
      const trimGain=['hollow','aframe'].includes(sea.data?.swell)&&!r.lip&&!c.up?fineGain+(1-fineGain)*clamp((r.railHold-.48)/.28):1;
      const neutralPocket=accessible&&!r.lipQueue&&!r.lip&&!r.surfaceSpinning&&!c.dive&&Math.abs(requested)<.15&&r.tube>.28&&r.inTube;
      const intent = r.surfaceSpinning ? 0 : neutralPocket&&drive?-.32:requested * (1 - .38 * r.legs)*trimGain;
      // Drop-to-bottom energy is retained in the board; pressure on the
      // inside rail redirects that speed up the face/down the line.
      const crestV0=sea.crestRate(r.z,r.vz,Math.abs(intent));
      const descent=Math.max(0,-water.sx*(r.vx-crestV0));
      // Bodyboard pumping is a loaded down-face stroke followed by an
      // up-face rail change. Relative descent and the measured rising
      // face under a loaded rail supply work; tapping on flat water or
      // holding a single rail does not generate repeated speed.
      // Release the stored energy over time into downline planing speed.
      if(sea.data?.trackIncident&&r.fullRide&&!sea.disablePump){
        const axis=c.railAnalog!=null?c.railAnalog:c.downFace?.5:c.back?-.9:0;
        const stroke=!r.lip&&!r.surfaceSpinning&&!r.groundLost&&r.legs<.45&&r.duck<.2?(axis>.22?1:axis<-.30?-1:0):0;
        const onFace=water.sx<-.13&&r.speed>7&&off>lipLine+.2;
        r.pumpEnergy=Math.max(0,(r.pumpEnergy||0)*Math.exp(-dt*.60));
        if(stroke!==r.pumpStroke){
          if(stroke===-1&&r.pumpStroke===1&&r.pumpStrokeAge>.11&&r.pumpStrokeAge<.92&&r.pumpDrop>.035){
            const gain=clamp(r.pumpDrop*10,0,1.8);
            r.pumpEnergy=clamp(r.pumpEnergy+gain,0,2.6);r.pumps=(r.pumps||0)+1;r.pumpFlash=.45;
          }
          r.pumpStroke=stroke;r.pumpStrokeAge=0;r.pumpDrop=0;
        }
        r.pumpStrokeAge=(r.pumpStrokeAge||0)+dt;
        if(stroke===1&&onFace&&r.pumpStrokeAge<.92)r.pumpDrop=Math.min(.35,(r.pumpDrop||0)+(descent+.55*Math.max(0,water.st)*clamp(-water.sx/.35))*dt);
        r.pumpFlash=Math.max(0,(r.pumpFlash||0)-dt);
      }

      r.dropCharge=clamp(r.dropCharge+dt*(descent*.85-.19));
      const bottomAmount=clamp((-intent-.18)/.65)*clamp((off-lipLine+.35)/1.15)*clamp((9.6*ds-off)/(1.5*ds));
      const bend=bottomAmount*(.54+.46*r.dropCharge);
      r.bottomDrive += (bend-r.bottomDrive)*Math.min(1,dt*(bend>r.bottomDrive?7:2.2));
      if(bend>.2)r.dropCharge=Math.max(0,r.dropCharge-dt*.35);
      r.bottomTurn=r.bottomDrive>.23;
      // The opposite rail turns back toward the broken pocket. A light
      // adjustment still trims; a committed outside carve bends the actual
      // velocity around, then release/inside rail brings it back downline.
      const cutIntent=!r.surfaceSpinning&&intent>.68&&off<8.2*ds&&
        (off<5.7*ds||r.cutbackReady||r.cutback>.12);
      if(r.bottomDrive>.28)r.cutbackReady=true;
      r.cutback += ((cutIntent?clamp((intent-.57)/.43):0)-r.cutback)*Math.min(1,dt*(cutIntent?5.8:5));
      r.cutbackPeak=Math.max(r.cutbackPeak,r.cutback);
      if(!cutIntent && r.cutback<.12 && r.cutbackPeak>.56){
        award('CUTBACK',160);r.cutbackPeak=0;r.cutbackReady=false;
      }
      const commitUp=clamp((-intent-.32)/.57);
      // Committed bottom turn requests real relative motion up the face;
      // don't slow the final climb just when the board approaches the lip.
      const railRate=(3.55+r.bottomDrive*3.2+commitUp*2.8+r.cutback*1.75)*vs;
      let railFloor=lipLine+.015,guardedClimb=false;
      if(sea.cfd&&intent<-.18&&(r.lip>0||sea.data?.bounds[3]>25)){
        // A held LIP arms the attempt; while a real hanging roof is
        // overhead, maintain a safe rail line (without moving the board).
        // The full climb opens only as the measured shoulder clears.
        guardedClimb=sea.roofAhead(r.x,r.z,r.vx,r.vz);
        if(guardedClimb){
          // A large open barrel still permits a bottom turn along its
          // lower riding skin. Only constrain the high rail near a roof;
          // don't disable the user's carve throughout the whole barrel.
          const gap=sea.aperture(r.x,r.z),room=clamp((gap-1.1)/1.8);
          railFloor=Math.max(railFloor,sea.preferredLine(r.z)-(.20+.70*room));
        }else if(r.lip>0)railFloor=Math.max(.40,lipLine-.58);
      }
      r.lineTarget=clamp(r.lineTarget+intent*railRate*dt,railFloor,10.3*ds);
      if(spinAssist&&r.surfaceSpinning){
        // A tucked board continues sliding along the real lower face.
        // Give it finite rail traction instead of freezing a stale crest offset.
        r.lineTarget+=clamp(sea.preferredLine(r.z)-r.lineTarget,-3.0*vs*dt,3.0*vs*dt);
      }
      if(sea.cfd&&Math.abs(intent)<.15&&!r.surfaceSpinning){const trim=sea.data?.swell==='aframe'?7.5:sea.data?.swell==='hollow'?5.8:sea.data?.bounds[3]>11?4.3:2.2;r.lineTarget+=clamp(sea.preferredLine(r.z)-r.lineTarget,-trim*vs*dt,trim*vs*dt);}
      // The loaded rail is what keeps a bodyboarder at the top. When
      // pressure is released without a queued launch, gravity brings the
      // board back under the open hollow instead of parking on the lip.
      if(!sea.cfd&&intent>-.20&&r.lip<=0&&!r.surfaceSpinning&&r.lineTarget<lipLine+.85)
        r.lineTarget=Math.min(lipLine+.85,r.lineTarget+dt*2.8);
      // Pose/rail load is separate from thumb position, so climbing with the
      // vertical control still shows the shoulder and elbow weighting the rail.
      const load = clamp(intent * 0.75 + (r.lineTarget - off) * 0.20, -1, 1);
      r.railLoad += (load - r.railLoad) * Math.min(1, dt * 9);
      // Oblique sidewash retains positive along-wall transport after
      // reflection. Capture that energy into down-line speed before the peak.
      const ahead=sea.sample(r.x+r.vx*.12,r.z+Math.max(0,r.vz)*.17);
      const currentZ=sea.data?.wall?sea.sidewashAt?.(r.x,r.z,r.vx,r.vz)??0:0;
      const positiveFlow=spinAssist&&(r.surfaceSpinning||r.spinRequest>0)?Math.max(0,currentZ):Math.max(0,water.sideUz,ahead.sideUz);
      const carried=clamp(currentZ/2.2)*(1-r.cutback)*clamp((-water.sx+.38)/.52);
      r.sidewashCarry=(r.sidewashCarry||0)+(carried-(r.sidewashCarry||0))*Math.min(1,dt*5);
      const reflect=Math.max(water.rebound,ahead.rebound);
      const washTarget=clamp(positiveFlow*.85+reflect*.43)*clamp(reflect/.22)*(1-r.cutback);
      r.washDrive+=(washTarget-r.washDrive)*Math.min(1,dt*(washTarget>r.washDrive?6:2.8));
      let targetSpeed = (sea.cfd?(sea.data?.bounds[3]>11?(8.4+2.4*clamp(Math.max(r.bottomDrive,commitUp,Math.abs(intent)*.65))):8.4)*(sea.data?.wall?vs:1+.12*(ds-1)):9.36) + r.washDrive*1.65 + (drive ? (sea.cfd&&sea.data?.bounds[3]>11?2.8:0.23) : 0) + (boost ? 0.66 : 0) + r.bottomDrive*(sea.cfd?(guardedClimb?1.0:3.6):4.55) + Math.min(.65,descent*.35) - r.cutback*1.1
        - r.duck * 3.1 - Math.abs(steer) * .55 - (r.surfaceSpinning ? .72 : 0) + .12*r.legs;
      // A current-facing wall must absorb board speed instead of
      // becoming an invisible accelerator. Keep the downline rail
      // authority in the open face; slow only on opposing flow.
      const wallDrag=sea.data?.trackIncident?clamp(Math.max(water.sx,0)/1.45)*clamp((-water.uz+.25)/1.75):0;
      const alongWall=sea.data?.trackIncident?clamp((water.sz-.25)/1.6)*clamp((-water.uz+.35)/1.8):0;
      targetSpeed-=alongWall*2.5;
      if(sea.data?.wall){
        // Capture the actual positive reflected current in the planing
        // line. A head-on or negative current supplies no bonus.
        targetSpeed+=clamp(positiveFlow*1.15,0,3.6)*clamp(reflect/.18);
        const currentCoupling=sea.data?.rampControl?.currentCoupling;
        // On a calibrated reflected swell, positive measured alongline
        // transport also contributes under active rail/GO input. Existing
        // recordings retain their proven handling; no bonus for opposing flow.
        targetSpeed+=Number.isFinite(currentCoupling)?r.sidewashCarry*clamp(currentCoupling,0,3.0):(r.manualPumpSeen||r.driveSeen?0:r.sidewashCarry*1.35);
        // A neutral rider trims fast as a physically recorded pocket
        // narrows. The current, rather than a teleport, drives the exit.
        const nowGap=sea.aperture(r.x,r.z),future=sea.apertureAt(r.x+r.vx*.32,r.z+r.vz*.32,.32);
        const closing=clamp((nowGap-future)/1.8)*clamp((3.8-nowGap)/1.8);
        if(nowGap>.8&&!r.lip)targetSpeed+=closing*clamp(positiveFlow*.65,0,1.8)*(1-clamp(Math.abs(requested)/.65));
      }
      const pumpAssist=sea.data?.trackIncident?clamp((r.pumpEnergy||0)/1.4):0;
      targetSpeed+=pumpAssist*4.5*(1-r.cutback);
      if(spinAssist&&r.surfaceSpinning)targetSpeed-=.65;
      if(spinAssist&&r.spinRequest>0)targetSpeed-=.4;
      // Different physical swell recordings carry their own measured
      // approach calibration. The proven default has no override.
      const rampControl=sea.data?.rampControl;
      if(rampControl?.earlyDriveDrag&&!r.lip&&Math.abs(requested)<.15&&!r.dryShoulderReady&&!r.inTube)targetSpeed-=rampControl.earlyDriveDrag*((drive?2.8:0)+(boost?.66:0));
      if(rampControl&&!r.lip&&(r.inTube&&Math.abs(intent)<.15||r.pumpStroke&&r.rideTime>.15&&water.sx<-.10&&(rampControl.pumpDriveDrag||0)>0&&!(rampControl.openShoulderHold&&r.tube>.5&&!r.inTube&&!sea.roofAhead(r.x,r.z,r.vx,r.vz)))){
        targetSpeed-=clamp(Math.abs(intent)<.15?rampControl.neutralDriveDrag||0:rampControl.pumpDriveDrag||0)*((drive?2.8:0)+(boost?.66:0));
      }
      const track=rampControl&&sea.rampGuideAt?.(sea.time-dt);
      if(track&&drive&&r.lip&&intent<-.30&&r.rideTime>.30&&Math.hypot(track[1]-r.x,track[2]-r.z)<16){
        const desired=track[4]+clamp((track[2]-r.z)*2,-3.5,3.5);
        targetSpeed+=(desired-targetSpeed)*clamp(rampControl.approachDrag||0);
      }
      const az = (targetSpeed - r.speed) * 2.65 - g * water.sz * 0.23;
      r.speed = clamp(r.speed + az * dt, 0, (13.4+.6*pumpAssist+(r.manualPumpSeen||r.driveSeen?0:.35*r.sidewashCarry))*vs);
      const vzTarget=r.speed*(1-1.32*r.cutback);
      r.vz += (vzTarget-r.vz)*Math.min(1,dt*8);
      const commitment=sea.cfd?clamp(Math.abs(intent)/.80):1;
      const guideV=sea.cfd?sea.guideRate(r.z,r.vz):0;
      const measuredV=sea.crestRate(r.z,r.vz,Math.abs(intent));
      const crestV=sea.cfd?guideV+(measuredV-guideV)*commitment:measuredV;
      // In an uncommanded trim, stay high as the measured opening
      // narrows. An active rail command immediately takes priority.
      // The board still has to fit the actual pocket; no wipeout immunity.
      const apertureNow=sea.cfd?sea.aperture(r.x,r.z):0;
      const threshold=3.5;
      const bias=1.4;
      const reef=sea.cfd&&sea.data.bounds[3]>25;
      const trimLimit=reef?.30:.15;
      const anticipate=sea.cfd&&sea.data.bounds[3]>11&&Math.abs(intent)<trimLimit&&!r.lip&&r.inTube?clamp((threshold-apertureNow)/1.5)*(reef?clamp(1-Math.abs(intent)/trimLimit):1):0;
      r.exitBias=(r.exitBias||0)+(anticipate*bias-(r.exitBias||0))*Math.min(1,dt*7);
      const lineError=sea.cfd?r.lineTarget+(sea.guideRidge(r.z)-lip.x)*(1-commitment)-off-r.exitBias*(1-commitment):r.lineTarget-off;
      const railIntent=guardedClimb?intent*(.25+.40*clamp((sea.aperture(r.x,r.z)-1.1)/1.8)):intent;
      const relativeV=clamp(lineError*(4.1+r.bottomDrive*2.4)+railIntent*(1.1+r.bottomDrive*1.4+r.cutback*.7+commitUp*1.5),-7.6*vs,5.6*vs);
      let desiredVx=crestV+relativeV;
      // Read the actual closing lip ahead. When the neutral rail line
      // would be swallowed, choose a reachable lower-skin exit before
      // it falls. This is bounded steering assistance, not a position
      // snap or an immunity to closed water.
      if(sea.data?.wall&&r.inTube&&!r.lip&&Math.abs(requested)<.65){
        r.exitPlanAge=(r.exitPlanAge||0)-dt;
        if(r.exitPlanAge<=0){
          const horizon=.46,zEnd=r.z+r.vz*horizon;
          const fgap=sea.apertureAt(r.x+desiredVx*horizon,zEnd,horizon),nowGap=sea.aperture(r.x,r.z);
          if(nowGap>1.1&&(fgap<1.05||fgap<nowGap*.52)){
            let best=null;
            for(const dx of [0,1.1,2.2,3.3,4.2,-1.0,-2.0]){
              const vx=desiredVx+dx/horizon;
              if(vx<-10||vx>11.3*vs)continue;
              let old=r.y,loss=0,minGap=Infinity;
              for(const tt of [.10,.20,.30,.40,horizon]){
                const xx=r.x+vx*tt,zz=r.z+r.vz*tt,h=sea.heightAt(xx,zz,tt),ap=sea.apertureAt(xx,zz,tt);
                if(sea.hitsBreakwall(xx,zz)){loss+=100;break;}
                const rise=h-old;old=h;
                loss+=Math.max(0,rise-.90)*5;
                if(ap>.05)minGap=Math.min(minGap,ap);
                if(ap>.05&&ap<.8)loss+=1.5;
              }
              const endGap=sea.apertureAt(r.x+vx*horizon,zEnd,horizon);
              const endpoint=sea.heightAt(r.x+vx*horizon,zEnd,horizon);
              // Either remain in genuinely open air above the lower skin,
              // or exit onto continuous open water before impact.
              loss+=endGap>.05&&endGap<1.0?3:0;
              loss+=Math.max(0,endpoint-r.y-1.2)*2;
              loss+=Math.abs(dx)*.22;
              if(!best||loss<best.loss)best={vx,loss};
            }
            r.exitPlanV=best&&best.loss<4?best.vx:null;
          }else r.exitPlanV=null;
          r.exitPlanAge=.085;
        }
        if(r.exitPlanV!=null){
          const mix=1-clamp(Math.abs(requested)/.65);
          desiredVx+=(r.exitPlanV-desiredVx)*mix;
        }
      }else r.exitPlanV=null;
      // On a large moving face, a neutral loaded rail naturally trims
      // shoreward rather than letting the swell climb through the board.
      // Evaluate the *recorded* future lower skin. Explicit climbing or
      // carving input takes priority; no position or velocity teleport.
      if(sea.data?.trackIncident&&Math.abs(intent)<.15&&!r.lip&&water.sx<-.30&&!r.surfaceSpinning){
        const horizon=.12,px=r.x+desiredVx*horizon,pz=r.z+r.vz*horizon;
        const expected=sea.heightAt(px,pz,horizon)-r.y;
        if(expected>.64)desiredVx+=clamp((expected-.64)/(-water.sx*horizon),0,5.0)*(1-Math.abs(intent)/.15);
      }
      // Optional rail assistance is a bounded correction toward a
      // physically validated corridor on this particular recorded wave.
      // Only a deliberate climb while LIP is armed activates it.
      // It never sets position, height, airborne state, or lift. A
      // correctly ridden line has zero correction; release LIP or
      // ease the rail and the player immediately regains ordinary trim.
      r.rampAssisting=false;
      if(sea.data?.trackIncident&&r.lip>0&&(c.lipHeld||c.lip)&&intent<-.3){
        const q=sea.rampGuideAt?.(sea.time-dt);
        if(q&&Math.hypot(q[1]-r.x,q[2]-r.z)<12){
          const mix=(rampControl?clamp(rampControl.guideBlend,.65,.98):.85)*clamp((-intent-.30)/.45);
          const dx=q[1]-r.x,dz=q[2]-r.z;
          const dead=(a,b)=>Math.sign(a)*Math.max(0,Math.abs(a)-b);
          const correctionX=clamp(dead(dx,.18)*8+dead(q[3]-r.vx,1.0)*.35,-7,7);
          const cap=rampControl?clamp(rampControl.guideLongCap,20,30):25;
          const correctionZ=clamp(dead(dz,.24)*32+dead(q[4]-r.vz,1.0)*2,-cap,cap);
          r.rampAssisting=Math.abs(correctionX)*mix>.25||Math.abs(correctionZ)*mix>1.5;
          desiredVx+=correctionX*mix;
          r.vz+=correctionZ*dt*mix;
        }
      }
      // Pumping under a pitching roof should drive toward the actual
      // forward-connected pocket, not force a climb through its roof.
      // The recorded corridor is a bounded trim correction, never a
      // speed teleport or a new surface/launch trigger.
      const pumpOpen=pumpAssist>.08&&r.tube>.5&&!r.inTube&&water.sx<-.18&&sea.aperture(r.x,r.z)<.30&&sea.terminalFoam(r.x,r.z)<.20&&!sea.roofAhead(r.x,r.z,r.vx,r.vz);
      r.pumpExitTime=pumpOpen?(r.pumpExitTime||0)+dt:0;
      if(r.pumpExitTime>.12)r.pumpEscaped=true;
      // A brief zero-aperture frame under a folding lip is not yet an
      // open shoulder. Keep momentum aligned until a real dry exit is
      // sustained, then hand full trim authority back to the rider.
      if((pumpAssist>.08||rampControl?.pumpStart&&r.pumpStroke&&r.inTube)&&!r.surfaceSpinning&&(r.inTube||guardedClimb||r.pumpStroke&&r.rideTime<1.0||r.tube>.5&&!r.pumpEscaped&&r.rideTime<3.35)){
        const q=sea.rampGuideAt?.(sea.time-dt);
        if(q&&Math.hypot(q[1]-r.x,q[2]-r.z)<16){
          const squeeze=r.inTube?clamp((3.0-sea.aperture(r.x,r.z))/1.5):0;
          const weight=clamp(Math.max(rampControl?.pumpTrimMin||0,.32+.55*pumpAssist+.30*squeeze),0,rampControl?.pumpTrimMin ? .98 : .94);
          const strokeOffset=r.lip?0:(r.pumpStroke||0)*(.15+.17*(1-squeeze))*(rampControl?.pumpStrokeScale??1);
          const guidedX=q[3]+clamp((q[1]+strokeOffset-r.x)*7,-8,8);
          desiredVx+=(guidedX-desiredVx)*weight;
          r.vz+=clamp((q[2]-r.z)*23+(q[4]-r.vz)*2.4,-30,26)*weight*dt*(rampControl?.pumpGuideLong??1);
        }
      }
      // Wider barrel: hold a reachable trim line in the actual open
      // pocket, rather than letting a single early thumb stroke steer
      // into the folding lip. No position, contact or launch overrides.
      if(rampControl?.pocketTrim&&r.pumpStroke&&!r.lip)r.pocketPumpIntent=true;
      if(rampControl?.pocketTrim&&(r.pocketPumpIntent||r.rideTime<(rampControl.pocketEntry??0))&&!r.lip&&!r.surfaceSpinning&&!c.dive&&r.cutback<.18&&!r.dryShoulderReady&&Math.abs(requested)<.98){
        const q=sea.rampGuideAt?.(sea.time-dt),roof=r.inTube||sea.roofAhead(r.x,r.z,r.vx,r.vz)||r.tube<.5;
        if(q&&roof&&Math.hypot(q[1]-r.x,q[2]-r.z)<13){
          const stroke=r.pumpStroke||0,energy=clamp(pumpAssist),w=rampControl.pocketTrim;
          const gx=q[3]+clamp((q[1]+stroke*(rampControl.pocketOffset??.35)-r.x)*7,-8,8);
          const zlead=energy*(rampControl.pocketLead??.5);
          desiredVx+=(gx-desiredVx)*w;
          r.vz+=clamp((q[2]+zlead-r.z)*24+(q[4]+energy*(rampControl.pocketSpeed??1)-r.vz)*4,-32,32)*w*dt;
        }
      }
      // Follow the *actual* forward-connected air corridor only during
      // an ordinary pump. If the projected path unexpectedly pinches,
      // seek a nearby board-width of clear water; the finite rail still
      // has to carry the board there. No position, elevation, speed,
      // collision or launch override, and a closed-out wave still wipes.
      if(rampControl?.heroPocketSafety&&r.inTube&&r.tube>.35&&!r.lip&&!r.takeoffBuffered&&!r.surfaceSpinning&&!c.dive&&r.cutback<.18&&(r.pumpStroke||pumpAssist>.12)&&Math.abs(requested)<.98){
        const h=.14,z=r.z+r.vz*h,x=r.x+r.vx*h;
        const ap=sea.apertureAt(x,z,h),forward=sea.forwardOpenAt(x,z,h);
        if(ap<1.9||!forward){
          let best=null,value=-Infinity;
          for(const dx of [-1.2,-.8,-.4,.4,.8,1.2]){
            const a=sea.apertureAt(x+dx,z,h);
            if(a<1.7||!sea.forwardOpenAt(x+dx,z,h)||sea.hitsBreakwall(x+dx,z))continue;
            const score=Math.min(a,3.5)-Math.abs(dx)*.45;
            if(score>value){value=score;best=dx;}
          }
          if(best!==null)desiredVx+=clamp(best/h,-5,5)*clamp(rampControl.heroPocketSafety,0,.75);
        }
      }
      // A held, buffered climb can trim down the validated lower-skin
      // corridor before the dry shoulder opens. The existing physical
      // launch test stays unchanged and cannot fire under a roof.
      if(rampControl?.bufferedGuide&&r.takeoffBuffered&&!r.dryShoulderReady&&!r.surfaceSpinning&&!c.dive){
        const q=sea.bufferedRampGuideAt?.(sea.time-dt)??sea.rampGuideAt?.(sea.time-dt);
        if(q&&Math.hypot(q[1]-r.x,q[2]-r.z)<16){
          const w=clamp(rampControl.bufferedGuide,0,.95);
          const gx=q[3]+clamp((q[1]-r.x)*7,-8,8);
          desiredVx+=(gx-desiredVx)*w;
          r.vz+=clamp((q[2]-r.z)*27+(q[4]-r.vz)*3,-32,32)*w*dt;
        }
      }
      // A light-touch trim keeps the lower face and forward-connected
      // pocket reachable before the player commits to an air. It uses the
      // measured corridor only while the rail is effectively neutral;
      // a manual carve, spin, dive or cutback immediately takes priority.
      if(rampControl&&!r.manualPumpSeen&&(!rampControl.heroSightCamera||drive)&&!(rampControl.openShoulderHold>=.25)&&(r.inTube||!rampControl.openShoulderHold&&r.tube>.3)&&!r.lip&&!r.takeoffBuffered&&!r.surfaceSpinning&&!c.dive&&r.cutback<.1&&Math.abs(requested)<.24){
        const q=sea.rampGuideAt?.(sea.time-dt);
        if(q&&Math.hypot(q[1]-r.x,q[2]-r.z)<14){
          const gap=sea.aperture(r.x,r.z),w=((rampControl.openShoulderHold ? .46 : .72)+.18*clamp((2.7-gap)/1.4))*(1-Math.abs(requested)/.24);
          const gx=q[3]+clamp((q[1]-r.x)*7,-8,8);
          desiredVx+=(gx-desiredVx)*w;
          r.vz+=clamp((q[2]-r.z)*24+(q[4]-r.vz)*3,-28,28)*w*dt;
        }
      }
      // A fast pump out of an open barrel can otherwise steer through a
      // rising lower skin before the board suspension can follow it.
      // Modulate the *requested* finite rail velocity using the actual
      // future lower surface, only for ordinary trim/pumps. Committed lip
      // climbs, deliberate extreme carves and real collisions are unchanged.
      if(rampControl?.railSafety&&!r.lip&&!r.surfaceSpinning&&!c.dive&&r.tube>.35&&(Math.abs(intent)<.90||r.pumpStroke)){
        const h=clamp(rampControl.railLookAhead??.16,.10,.28),limit=clamp(rampControl.railRiseLimit??.36,.15,.50),px=r.x+(r.vx*.45+desiredVx*.55)*h,pz=r.z+r.vz*h;
        const y=sea.heightAt(px,pz,h),rise=y-r.y-Math.max(0,r.boardVy||0)*h*.55;
        const gap=sea.apertureAt(px,pz,h);
        if(rise>limit&&(water.sx<-.2||gap<.2)){
          let best=desiredVx,bestCost=Math.max(0,rise-limit)*4;
          for(const delta of [1.4,2.8,4.2,5.6]){
            const vx=desiredVx+delta,x=r.x+(r.vx*.45+vx*.55)*h;
            if(sea.hitsBreakwall?.(x,pz))continue;
            const a=sea.apertureAt(x,pz,h),height=sea.heightAt(x,pz,h)-r.y-Math.max(0,r.boardVy||0)*h*.55;
            if(a>.25&&a<1.1)continue;
            const cost=Math.max(0,height-limit)*4+delta*.12;
            if(cost<bestCost){bestCost=cost;best=vx;}
          }
          desiredVx+=(best-desiredVx)*clamp(rampControl.railSafety,0,.95);
        }
      }
      if((spinAssist&&r.surfaceSpinning||accessible&&r.tube>.28&&Math.abs(requested)<.15)&&!r.lipQueue&&!r.lip&&!c.dive&&!r.dryShoulderReady&&r.inTube){
        const q=sea.rampGuideAt?.(sea.time-dt);
        if(q&&Math.hypot(q[1]-r.x,q[2]-r.z)<15){
          const strength=r.surfaceSpinning?.90:.84;
          const gx=q[3]+clamp((q[1]-r.x)*7,-8,8);
          desiredVx+=(gx-desiredVx)*strength;
          r.vz+=clamp((q[2]-r.z)*30+(q[4]-r.vz)*4,-32,32)*strength*dt;
        }
      }
      if((accessible||spinAssist&&r.surfaceSpinning)&&!c.dive&&(r.inTube||guardedClimb||r.surfaceSpinning)&&(!r.lip||guardedClimb)){
        const h=.16,px=r.x+(r.vx*.45+desiredVx*.55)*h,pz=r.z+r.vz*h;
        const risk=(vx)=>{
          let cost=0,old=r.y;
          for(const tt of [.08,.16,.24]){
            const x=r.x+(r.vx*.42+vx*.58)*tt,z=r.z+r.vz*tt;
            if(sea.hitsBreakwall(x,z))return 100;
            const y=sea.heightAt(x,z,tt),a=sea.apertureAt(x,z,tt);
            const rise=y-old;old=y;
            cost+=Math.max(0,rise-.26)*5+Math.max(0,y-r.y-Math.max(0,r.boardVy||0)*tt-.52)*2.3;
            if(a>.20&&a<1.1)cost+=(1.1-a)*1.7;
          }
          return cost;
        };
        const base=risk(desiredVx);
        if(base>.12){
          let best=desiredVx,score=base;
          for(const add of [1.4,2.8,4.2,5.6,-1.4,-2.8]){
            const v=clamp(desiredVx+add,-10,11.3*vs),cost=risk(v)+Math.abs(add)*.09;
            if(cost<score){score=cost;best=v;}
          }
          desiredVx+=(best-desiredVx)*(r.surfaceSpinning?.83:.70);
        }
      }
      const safeVx=desiredVx>0?desiredVx*(1-.83*wallDrag):desiredVx;
      const rawAx = (safeVx - r.vx) * (7.4+4.0*r.bottomDrive+2*r.cutback) - g * water.sx * 0.12 + 0.07 * water.ux;
      // Finite rail authority: the body and board have inertia even
      // when a recorded crest changes direction in one frame.
      // A loaded rail retains lateral authority for a short time after
      // a pump, letting a rider trim out without holding the LIP button.
      const pumpRail=pumpAssist>.08&&!r.pumpEscaped&&r.tube>.5?pumpAssist*.73:0;
      const authority=(10+90*clamp(Math.max(Math.abs(intent),pumpRail,spinAssist&&r.surfaceSpinning?.38:0)/.80))*vs;
      const ax=sea.cfd?clamp(rawAx,-authority,authority):rawAx;
      r.vx = clamp(r.vx + ax * dt, -10.0, sea.cfd?11.3*vs:7.3);
      if(backwardRecovery){
        // Landing backwards bleeds speed and slides with the foam instead
        // of forcing the normal high-speed rail target through the crest.
        r.vx+=(Math.max(.8,water.ux*.22+1.6)-r.vx)*Math.min(1,dt*12);
        r.vz+=((r.closeoutLanded?4.4:7.6)-r.vz)*Math.min(1,dt*7);
        r.speed=Math.hypot(r.vx,r.vz);r.lip=0;
      }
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
      const touchingLip=(!sea.cfd||sea.aperture(r.x,r.z)>.6&&!guardedClimb)&&lip.h>.55&&lip.b>.15&&wantCrest&&
        (nearCrest||impactOff<lipLine+.21)&&r.lineTarget<lipLine+.55;
      r.lipContact=touchingLip;
      if(touchingLip)r.contactHold+=dt;else r.contactHold=Math.max(0,r.contactHold-dt*4);
      // Measure the physical rise of the contacted surface along the
      // upcoming board trajectory. The smoothing removes the SWE
      // substep jitter without converting horizontal speed into a jump.
      const predictedZ=r.z+r.vz*dt,predictedX=Math.max(r.x+r.vx*dt,sea.ridge(predictedZ)+lipLine);
      const nextY=sea.height(predictedX,predictedZ);
      // Measure the actual lower-surface path followed by this board,
      // rather than multiplying a clamped spatial derivative by a large
      // speed. Keep several physics ticks of real contact. An opposing
      // wall used to produce a wildly inflated 40 m/s derivative here.
      let contactRise=water.st+water.sx*r.vx+water.sz*r.vz,boardRise=0;
      if(sea.cfd){
        const history=r.contactPath||(r.contactPath=[]);
        history.push({t:r.t,y:water.y,by:r.y});
        while(history.length>1&&r.t-history[0].t>.105)history.shift();
        const past=history[0],elapsed=r.t-past.t;
        if(elapsed>=.05){contactRise=(water.y-past.y)/elapsed;boardRise=(r.y-past.by)/elapsed;}
      }
      const rawRise=sea.cfd?clamp(contactRise,-10,12):clamp((nextY-r.y)/dt,-10,12);
      r.groundRise+=(rawRise-r.groundRise)*Math.min(1,dt*12);
      const behind=sea.height(r.x-r.vx*.075,r.z-r.vz*.075);
      const forwardRise=(water.y-behind)/.075;
      const actualClimb=Math.max(0,-(r.vx-crestV));
      const faceRise=Math.max(0,-water.sx*actualClimb);
      const shape=sea.launchRamp(r.x,r.z,lip.x);
      const noseShape=sea.launchRamp(r.x+r.vx*.12,r.z+r.vz*.12);
      const lipReady=touchingLip&&r.closeout<.8&&lip.b>.30&&actualClimb>.95&&
        Math.max(r.groundRise,faceRise)>2.55&&Math.max(r.groundRise,forwardRise)>.75;
      // The wedge shoulder must physically rise into the path; the
      // reflected-energy flag alone is not a valid launch.
      // A steep opposing wall is not a bodyboarding air ramp. The
      // rail must move up the shore-facing front of the moving crest.
      // Positive shoreward slope or purely downline rise cannot launch
      // the board, however large the numerical contact derivative.
      const faceRamp=water.sx<-.18&&actualClimb>.75&&faceRise>.85;
      // Reflected sidewash can create an oblique A-frame ramp. Its flow
      // must travel WITH the rider, its front cannot face directly back
      // into the main swell, and its measured contact path must rise.
      // A numerical downline slope alone is not permission to launch.
      const xRise=water.sx*r.vx,zRise=water.sz*r.vz,pathRise=xRise+zRise;
      const wedgeRamp=water.sx<.9&&water.sz>.30&&water.uz>.75&&r.vz>3&&
        zRise>1.25&&zRise>=Math.abs(xRise)*.65&&(actualClimb>.45||pathRise>2.0)&&contactRise>2.5;
      const cfdSlope=sea.cfd&&sea.aperture(r.x,r.z)<.40&&(faceRamp||wedgeRamp)&&!r.groundLost;
      const opposing=sea.cfd&&water.uz<-1.7&&water.sx>-.35;
      const cfdRise=cfdSlope&&!opposing&&contactRise>2.1;
      if(sea.cfd)r.cfdRiseTime=cfdRise?(r.cfdRiseTime||0)+dt:0;
      // Use upward motion across the actual wave face; downline
      // rise contributes only a bounded fraction to a valid release.
      const releaseRise=clamp(Math.min(contactRise,wedgeRamp?contactRise*.90:faceRise+Math.max(0,water.st)*.40+Math.min(faceRise*.65,Math.max(0,water.sz*r.vz)*.55)),0,6.2*vs);
      // A real lip turns the loaded rail *away* from the wave, toward
      // the beach. Redirect existing horizontal momentum rather than
      // adding a second downline boost that drives through the next lip.
      const normalLength=Math.max(.01,Math.hypot(water.sx,water.sz));
      const normalZ=-water.sz/normalLength;
      const turn=.32+.18*clamp(faceRise/5);
      let releaseVz=sea.cfd?clamp(r.vz*(1-turn)+normalZ*1.25,2.2,Math.max(2.2,r.vz)):r.vz;
      const available=Math.hypot(r.vx,r.vz);
      const redirected=Math.sqrt(Math.max(0,available*available-releaseVz*releaseVz));
      let releaseVx=sea.cfd?clamp(redirected*.82+Math.max(0,water.ux)*.30,1.5,6.1*vs):clamp(Math.abs(r.vx)*.42+Math.max(0,water.ux)*.50+releaseRise*.33,1.5,5.8*vs);
      // Each recorded peak has its own measured release line. Preserve
      // the horizontal speed while a more oblique ramp redirects a
      // smaller fraction shoreward. This is still subject to the exact
      // swept-liquid release and landing checks below.
      const airShoreBias=sea.data?.rampControl?.airShoreBias;
      if(sea.cfd&&Number.isFinite(airShoreBias)){
        const launchSpeed=Math.hypot(releaseVx,releaseVz);
        const heading=Math.atan2(releaseVx,releaseVz)*clamp(airShoreBias,.50,1);
        releaseVx=Math.sin(heading)*launchSpeed;releaseVz=Math.cos(heading)*launchSpeed;
      }
      // A loaded board can sit a little below a continuous steep face.
      // It must itself be rising, and the actual starting point must clear
      // the swept water surface. A plunging pocket never qualifies.
      const surfaceContact=Math.abs(r.y-water.y)<.14||
        (sea.cfd&&sea.aperture(r.x,r.z)<.05&&Math.abs(r.y-water.y)<.34&&boardRise>2.0&&boardRise>=.45*contactRise);
      const actualTakeoff=sea.cfd&&wantCrest&&cfdRise&&r.cfdRiseTime>.028&&r.groundRise>1.0&&releaseRise>2.4&&surfaceContact;
      let clear=false;
      if(actualTakeoff){
        const vy=releaseRise*1.02+.2*r.bottomDrive;
        // The rail can deflect a little either side of its physical outgoing
        // direction. Keep exactly the same horizontal momentum and lift,
        // and only release if an actual dry path exists. This is not an
        // impulse or movement through water to a chosen point.
        const speed=Math.hypot(releaseVx,releaseVz),heading=Math.atan2(releaseVx,releaseVz);
        for(const turn of [0,.16,-.16,.30,-.30]){
          const a=clamp(heading+turn,.30,1.25),vx=Math.sin(a)*speed,vz=Math.cos(a)*speed;
          if(vx<1.5||vx>6.1*vs||vz<2.2)continue;
          if(ds<=1||sea.clearRelease(r.x,r.y,r.z,vx,vy,vz,vz)){
            releaseVx=vx;releaseVz=vz;clear=true;break;
          }
        }
      }
      const cfdReady=actualTakeoff&&clear;
      const sideReady=sea.cfd ? cfdReady&&sideRamp : sideRamp&&shape.side>.68&&shape.energy>.32&&off<7.18&&off>5.60&&
        Math.max(forwardRise,r.groundRise,faceRise)>3.05&&r.groundRise>1.15&&
        (forwardRise>1.2||actualClimb>1.35);
      const endReady=sea.cfd?cfdReady&&endRamp:endRamp&&shape.end>1.28&&Math.max(forwardRise,r.groundRise)>2.9&&r.groundRise>1.85;
      const ready=sea.cfd?cfdReady:endReady||sideReady||lipReady;
      const approach=!r.surfaceSpinning&&(sea.cfd?wantCrest||cfdSlope:sideRamp||endRamp||wantCrest&&lip.b>.15)&&r.speed>6&&r.duck<.4&&!r.cool&&(sea.cfd?off>=-1.0&&off<9*ds:off>=lipLine-.15&&off<9);
      if(approach){
        r.rampApproach=true;
        r.ramp=ready?1:-1;
        r.rampType=endReady||endRamp&&!sideReady&&!lipReady?'closeout':sideReady||sideRamp?'wedge':'lip';
        const power=endReady?Math.max(.48,endSection):sideReady||sideRamp?Math.max(impulse,collision*.77):Math.max(.18,lip.b*.46);
        r.cue=guardedClimb?(r.rampAssisting?'KEEP CARVING — OPEN SHOULDER':'WAIT FOR OPEN SHOULDER'):ready?'RAMP CONTACT — HIT LIP':
          r.lip>0?(off<lipLine+.5&&actualClimb<.7?'DROP THEN CLIMB':'LIP ARMED — CARVE UP'):
          wantCrest?'HOLD LIP + CARVE UP':endRamp?'CLOSEOUT RAMP — HOLD LIP':off<5.5?'DROP DOWN THE FACE →':'CARVE UP TO RAMP ←';
        // LIP only buffers the release. It cannot fire on a flat highline
        // or nearby section. The initial height is the sampled board
        // contact and the vertical velocity comes from the rising face.
        if(r.lip>0&&ready&&Math.abs(water.y-r.y)<.35){
          const rise=sea.cfd?releaseRise:Math.max(0,r.groundRise,forwardRise,lipReady||sideReady?faceRise:0);
          r.launchOff=off;r.fromLip=lipReady;
          r.launchDiagnostics={x:r.x,z:r.z,height:water.y,priorY:r.y,rise,groundRise:r.groundRise,
            forwardRise,faceRise,side:shape.side,end:shape.end,energy:shape.energy,contact:lipReady,off};
          if(sea.cfd)Object.assign(r.launchDiagnostics,{frame:sea.frame.frame,contactRise,aperture:sea.aperture(r.x,r.z),slopeX:water.sx,slopeZ:water.sz,actualClimb,boardRise,xRise,zRise,pathRise,flowZ:water.uz,releaseVx,releaseVz,guardedClimb,faceRamp,wedgeRamp,rampElevation:water.y-Math.min(sea.height(r.x+1.5*ds,r.z),sea.height(r.x+3.0*ds,r.z),water.y),rampCrestHeight:lip.h-water.y});
          if(!sea.cfd)r.y=water.y+.025;
          // Contact redirects a loaded rail toward the beach. Only
          // measured upward trajectory and physical reflected pressure
          // add vertical impulse; there is no speed-proportional jump.
          const pressure=endReady?1.15+1.15*power:sideReady?(1.45+.55*shape.side)*power:.95*power;
          r.launch=r.vy=clamp(sea.cfd?rise*1.02+.2*r.bottomDrive:rise*1.02+.42+pressure+.36*r.bottomDrive,2.65,9.0*vs);
          r.air=.001;
          // The outer shoulder is already closer to shore, so its exit
          // redirects less lateral speed than a full lip release.
          r.vx=sea.cfd?releaseVx:sideReady&&!lipReady?clamp(.88+power*.52+Math.abs(r.vx)*.075,1.05,1.95):
            clamp(.85+power*1.25+Math.abs(r.vx)*.20+r.bottomDrive*.36,1.05,3.30);
          if(sea.cfd){r.vz=releaseVz;r.speed=releaseVz;}
          r.launchVx=r.vx;
          r.airTrick='';r.invertStage='';r.invertReleased=true;r.trickStart=r.trickProgress=0;r.trickDone=false;
          r.airYaw=r.airPitch=r.airStyle=r.airPop=0;
          if(sideReady||sideRamp){r.sideArmed=false;r.clearSide=0;}
          if(endReady)r.closeoutArmed=false;
          r.airType=endReady?'closeout':lipReady?'lip':'wedge';
          r.contactHold=0;r.lip=0;r.lipQueue=0;r.lipQueueActive=false;r.flash=0;r.cue='';r.roll=0;r.ramp=-1;
          // CFD launch starts at the board's actual current position.
          // Integrate its first ballistic step with the next water frame.
          if(sea.cfd)return;
        }
      }else if(r.lip>0&&r.lip<.08&&!r.cool&&r.duck<.4){
        // An expired request is simply a missed ramp, not an automatic
        // slash or line-target teleport.
        r.lip=0;r.cue='MISSED RAMP — TRY HOLDING LIP';
      }
      if(!approach&&r.lip>0&&!r.surfaceSpinning&&!r.cool&&!r.air){
        r.cue=off<lipLine+.55?'DROP THEN CARVE UP':'LIP ARMED — CARVE LEFT / DOWN';
      }
      const lost = ((!r.backflipRecovery&&!r.closeoutLanded&&r.closeout<(r.fullRide?.63:.8))&&((!sea.cfd||!r.inTube)&&(off < (sea.cfd?-.65:lipLine-.18) || off > (r.fullRide?8.85:10)*ds))) || r.speed < 4.6 || (!sea.cfd&&r.x > WALL - 1);
      r.danger = clamp(r.danger + dt * (lost ? 1.65 : -2.3));
      if (!r.cue && sea.cfd && r.inTube && (!r.openBarrel||sea.aperture(r.x,r.z)<1.4)) r.cue='BARREL CLOSING — DRIVE OUT';
      if (!r.cue && sea.cfd && !r.inTube && noseShape.side>.32 && r.speed>6) r.cue='RAMP AHEAD — CARVE UP + HOLD LIP';
      if(!r.air&&r.pumpFlash>.05&&!r.lip&&r.inTube&&r.danger<.05)r.cue='PUMP — DRIVE OUT';
      r.openShoulder=!!(sea.data?.trackIncident&&!r.air&&r.tube>.5&&!r.inTube&&water.sx<-.22&&sea.aperture(r.x,r.z)<.30&&sea.terminalFoam(r.x,r.z)<.20&&!sea.roofAhead(r.x,r.z,r.vx,r.vz));
      if(r.openShoulder&&!r.lip&&r.danger<.05&&!r.surfaceSpinning){
        if(sea.data?.rampControl?.openShoulderHold&&!r.dryShoulderReady){r.openShoulder=false;r.cue='BUILD SPEED — SHOULDER OPENING';}
        else r.cue='OPEN SHOULDER — HOLD LIP';
      }
      if(sea.data?.rampControl?.openShoulderHold&&r.takeoffBuffered&&!r.dryShoulderReady&&r.danger<.05)
        r.cue='DRIVE OUT — LIP BUFFERED';

      if (!r.cue && (r.sidewashCarry>.20||r.washDrive>.26)&&(!accessible||currentZ>.44)) r.cue='SIDEWASH DRIVE';
      if (!r.cue && r.bottomTurn) r.cue='BOTTOM TURN';
      if (!r.cue && r.cutback>.35) r.cue='CUTBACK';
      if (!r.cue && !r.surfaceSpinning && !r.spinCooldown && Math.abs(r.carveEnergy) > .29 && r.speed > 5.8) r.cue = 'LIFT FINS TO SPIN';
      if (r.danger > 0.05) r.cue = off > 5 ? '←  CUT BACK' : 'DRIVE OUT  →';
      // Once the actual peeling face has dissipated, ridge detection can
      // legitimately move to a distant swell. A supported rider already
      // clear of the barrel should coast in, not chase that remote crest
      // and get a fictitious lost-rail wipeout on flat open water.
      if(sea.data?.rampControl?.cleanShoulderRunout&&r.fullRide&&r.tube>.55&&!r.lip&&!r.inTube&&off>10*ds&&
        sea.aperture(r.x,r.z)<.18&&!sea.roofAhead(r.x,r.z,r.vx,r.vz)&&Math.abs(water.sx)<.35&&Math.abs(water.sz)<.35&&Math.abs(r.y-water.y)<.35&&r.speed>4.6){
        r.cleanExit=true;r.phase='wash';r.phaseTime=0;r.danger=0;r.lip=0;r.surfaceSpinning=false;
        runout(r,dt);return;
      }
      if (r.danger >= 1 || r.contactHold>(r.fullRide?.49:.72) || (!sea.cfd&&r.x > WALL - 0.55)) {
        beginWipeout(r,r.contactHold>.48?'CAUGHT BY THE LIP':r.x>WALL-.55?'HIT THE BREAKWALL':'LOST THE RAIL');
        return;
      }
    } else {
      r.railLoad *= Math.exp(-dt * 3);
      r.bottomDrive*=Math.exp(-dt*2);r.cutback*=Math.exp(-dt*4);r.groundRise=0;
      r.washDrive*=Math.exp(-dt*2);
      r.vz += (r.speed-r.vz)*dt*1.8;
      // Shoreward release is not overwritten with an up-face correction.
      // The stick can trim the trajectory but most motion is ballistic.
      r.vx += (r.lean*.80-r.vx*.43)*dt;
      // A second LIP press during a roll queues the air spin. It may
      // be committed before the roll is complete, but the roll must
      // finish first; both rotations have physically limited airtime.
      if(r.airTrick==='roll'&&!r.trickDone&&(c.lip||legEdge)){
        r.arsDirection=(Number(c.steer)||0)>.32?1:-1;
        r.arsStart=r.air;r.arsRollFrom=r.angle;r.arsYawFrom=r.airYaw;r.arsPitchFrom=r.airPitch;
        r.arsRollDuration=clamp(.51*(1-r.trickProgress),.12,.51);
        r.arsSpinDuration=.51;
        r.airTrick='ars';r.trickProgress=0;r.trickDone=false;r.lip=0;
      }
      if((r.lip||legEdge||c.airTrick) && r.air>.045 && !r.airTrick){
        const remaining=(r.vy+Math.sqrt(Math.max(0,r.vy*r.vy+19.62*Math.max(0,r.height))))/9.81;
        if((r.fullRide?remaining>.19&&r.vy>-6.4:remaining>.53&&r.vy>-.9)){
          // Neutral LIP: invert. Horizontal LIP: yaw 360. Up+LIP or FINS:
          // true longitudinal barrel roll. Explicit buttons may choose too.
          const steerInput=Number(c.steer)||0;
          const trick=c.airTrick || (legEdge||c.downFace?'roll':c.back?'backflip':steerInput<-.32?'forward':steerInput>.32?'reverse':'invert');
          if(['invert','forward','reverse','roll','backflip'].includes(trick)){
            r.airTrick=trick;
            r.roll=r.trickStart=r.air;
            const desired=trick==='invert'?(r.fullRide?.60:.85):trick==='roll'?.79:trick==='backflip'?.87:.84;
            r.trickDuration=r.fullRide?desired:Math.min(desired,remaining*.83);
            r.trickDone=false;r.trickProgress=0;r.lip=0;
            r.entryRoll=r.angle;r.entryYaw=r.airYaw;r.entryPitch=r.airPitch;
            if(trick==='invert'){
              r.invertStage='enter';r.invertElapsed=0;r.invertReleased=!c.lipHeld;r.invertReturnDuration=0;
            }
          }
        } else {r.lip=0;}
      }
      if(r.airTrick){
        r.cue=({invert:'INVERT',forward:'AIR FORWARD 360',reverse:'AIR REVERSE 360',roll:'BARREL ROLL',backflip:'BACKFLIP',ars:'ARS — ROLL + SPIN'})[r.airTrick];
        if(r.airTrick==='invert'&&!r.invertReleased&&r.invertStage==='hold'){
          const remaining=(r.vy+Math.sqrt(Math.max(0,r.vy*r.vy+19.62*Math.max(0,r.height))))/9.81;
          r.cue=remaining<r.trickDuration*.47+.14?'RELEASE TO LAND':'HOLD INVERT';
        }
      }
      else r.cue='CHOOSE AIR TRICK';
    }
    if(sea.cfd&&!r.air&&!r.crash){
      // Never let a grounded board step from the lower riding skin
      // onto the upper side of a folded lip. Slide along the contacting
      // face if there is a continuous reachable lower branch. If the
      // liquid actually rises around *all* reachable points, the
      // subsequent physical wipeout test still applies.
      const x0=r.x,z0=r.z,prior=r.cfdGround??r.y;
      let dx=r.vx*dt,dz=r.vz*dt;
      const here=sea.height(x0,z0),tracked=sea.data?.trackIncident;
      const armedRail=r.lip>0&&r.bottomDrive>.22&&r.railLoad<-.25;
      // A normal bottom turn also loads the rail on a steep *unbroken*
      // face. Its measured support can lift the board without requiring
      // an armed jump. This never authorizes launch or roof penetration.
      const loadedTrim=sea.data?.rampControl?.planingRail&&r.tube>.35&&!r.lip&&r.railLoad<-.18&&water.sx<-.40&&
        r.y>=here-.32&&!c.dive&&!sea.roofAhead(x0,z0,r.vx,r.vz);
      const loaded=tracked&&(armedRail||loadedTrim)&&water.sx<-.32&&sea.aperture(x0,z0)<.08&&!r.groundLost;
      r.contactBoost=loaded;
      const valid=(x,z)=>{
        const h=sea.height(x,z);
        const grip=loaded&&sea.aperture(x,z)<.08;
        const maxSpatial=grip?.20:.14,maxTemporal=grip?.26:.50;
        return tracked?h-here<=maxSpatial&&h-prior<=maxTemporal:h-prior<=.65;
      };
      if(!valid(x0+dx,z0+dz)){
        let found=false;
        for(const [a,b] of tracked?[[.65,1],[.35,1],[0,1],[-.25,1],[.5,.65],[0,.65],[-.25,.65],[.2,.3],[0,.3],[0,0]]:[[.5,1],[0,1],[-.30,1],[.5,.7],[0,.7],[-.30,.7],[.1,.4]]){
          if(valid(x0+dx*a,z0+dz*b)){dx*=a;dz*=b;found=true;break;}
        }
        // When a requested up-face step loses contact, the rail may
        // instead scrub shoreward along the same reachable lower skin.
        // Test a few board-width fractions, not a new position snap.
        if(!found&&tracked&&sea.data?.rampGuide&&!r.lip&&!r.groundLost){
          const max=11.3*vs*dt;
          for(const a of [.35,.65,1]){
            const xx=clamp(dx+max*a,-max,max);
            for(const b of [1,.65,.3,0]){
              if(valid(x0+xx,z0+dz*b)){dx=xx;dz*=b;found=true;break;}
            }
            if(found)break;
          }
        }
        if(found){r.vx=dx/dt;r.vz=dz/dt;r.cue='TRIM UNDER THE LIP';r.railSlide=true;}
        // If the measured moving water engulfs the board at every
        // reachable position, it is a wipeout, not a vertical snap.
        else if(tracked){
          // The recording is sampled at finite intervals. If the
          // lower skin moves up within an actual open pocket, brake
          // briefly and reacquire contact; do not jump to its new y.
          const gap=sea.aperture(x0,z0),depth=here-r.y;
          if(gap>1.0&&depth<.72&&r.y+.40<here+gap-.08){
            dx=dz=0;r.vx*=.45;r.vz*=.70;r.railSlide=true;
          }else if(r.fullRide&&gap<.25&&(r.rideTime>2.7&&sea.terminalFoam(x0,z0)>.18&&sea.lip(z0).endFoam>.20||r.rideTime>1.6&&!r.lip&&sea.terminalFoam(x0,z0)>.26&&sea.lip(z0).endFoam>.32)){
            // A landed, aerated, closed lip is a runout. Its physical
            // collapse can occur earlier with a different paddle-in;
            // do not require the old route's 2.7 second timestamp.
            // Before closure or when trying to hit the lip, contact
            // remains a genuine wipeout rather than a teleport.
            r.phase='wash';r.phaseTime=0;r.lip=0;r.surfaceSpinning=false;
            runout(r,dt);return;
          }else{beginWipeout(r,'CAUGHT BY THE LIP');return;}
        }
      }else r.railSlide=false;
      r.x=x0+dx;r.z=z0+dz;
    }else{r.x += r.vx*dt;r.z += r.vz*dt;}
    if(sea.cfd&&sea.hitsBreakwall(r.x,r.z)){beginWipeout(r,'HIT THE BREAKWALL');return;}
    if(sea.cfd&&!r.air&&r.fullRide&&r.x>WALL-.85){
      // The widened recording contains real landing water beyond the
      // previous shore edge. After a clean landing, retain the backward
      // recovery and run out on that surface, never clamp back to x=15.
      let continuing=false;
      if(sea.data?.sectionRunout&&r.x<sea.shoreLimit()-.85){
        const here=sea.sample(r.x,r.z);
        // Do not end at the old small-wave shore plane when the actual
        // recorded wider face is still steep and planing water is ahead.
        // It is still an ordinary ride: contact, lip and wipeout tests run.
        if(!r.sectionLookTime||r.t-r.sectionLookTime>.10){
          r.sectionLookTime=r.t;r.sectionLook=sea.hasReachableShoulder(r.x,r.y,r.z,r.vx,r.vz);
        }
        continuing=!!r.sectionLook||here.sx<-.22&&sea.aperture(r.x,r.z)<.25&&sea.terminalFoam(r.x,r.z)<.38;
      }
      if(!continuing&&(!sea.data?.rampControl?.wideLanding||(!r.backflipRecovery&&!r.inTube&&sea.aperture(r.x,r.z)<.2&&Math.abs(r.y-sea.height(r.x,r.z))<.4))){
        r.phase='wash';r.phaseTime=0;r.closeoutLanded=true;
        if(sea.data?.rampControl?.wideLanding)r.cleanExit=sea.terminalFoam(r.x,r.z)<.3;
        return;
      }
    }
    // Resolve the moving crest contact every physics tick. A prone board
    // cannot travel across the roof of the barrel: either ride the highline,
    // release into the air, or be caught by the pitching lip.
    if(!r.air && !r.crash&&!sea.cfd){
      const next=sea.lip(r.z),limit=next.x+next.contact;
      if(r.x<limit){
        r.x=limit;
        r.vx=Math.max(r.vx,sea.crestRate(r.z,r.vz));
        r.lineTarget=Math.max(r.lineTarget,next.contact);
      }
    }
    const surface = r.air&&sea.cfd?sea.airHeight(r.x,r.z):sea.height(r.x, r.z);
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
        let p=clamp((r.air-r.trickStart)/r.trickDuration),arc=Math.pow(Math.sin(Math.PI*p),.82);
        if(r.airTrick==='ars'){
          const elapsed=r.air-r.arsStart;
          p=clamp(elapsed/(r.arsRollDuration+r.arsSpinDuration));
          // Phase one: finish the longitudinal roll from the actual
          // orientation at second press. Phase two: a full horizontal
          // air spin. No pose discontinuity at the roll-to-spin seam.
          const smooth=x=>{const u=clamp(x);return u*u*(3-2*u);};
          if(elapsed<r.arsRollDuration){
            const u=smooth(elapsed/r.arsRollDuration);
            r.angle=r.arsRollFrom+(2*Math.PI-r.arsRollFrom)*u;
            r.airYaw=r.arsYawFrom*(1-u);r.airPitch=r.arsPitchFrom*(1-u);
            r.airStyle=.35+.20*Math.sin(Math.PI*u);r.arsSpinPhase=0;
          }else{
            const u=clamp((elapsed-r.arsRollDuration)/r.arsSpinDuration);
            r.arsSpinPhase=u;r.angle=2*Math.PI+.34*Math.sin(Math.PI*u);
            r.airYaw=r.arsDirection*2*Math.PI*smooth(u);r.airPitch=.13*Math.sin(Math.PI*u);
            r.airStyle=.34+.25*Math.sin(Math.PI*u);
          }
          r.trickProgress=p;r.trickDone=p>=1;
          if(r.trickDone){r.angle=r.airYaw=r.airPitch=r.airStyle=0;}
        }else{
        if(r.airTrick==='invert'&&r.invertStage){
          // Enter, hold and return have independent clocks. A quick tap
          // still performs an invert, but holding LIP freezes its apex
          // pose; release starts recovery even if the rider has passed apex.
          const dur=r.trickDuration,entryDur=dur*.43,minimumHold=dur*.10;
          let returnDur=r.invertReturnDuration||dur*.47;
          const smooth=x=>{const q=clamp(x);return q*q*(3-2*q);};
          r.invertElapsed+=dt;
          if(!c.lipHeld)r.invertReleased=true;
          if(r.invertStage==='enter'&&r.invertElapsed>=entryDur){
            r.invertElapsed-=entryDur;r.invertStage='hold';
          }
          if(r.invertStage==='hold'&&r.invertReleased&&r.invertElapsed>=minimumHold){
            // Do not subtract an arbitrary long hold from the return clock.
            r.invertElapsed=0;r.invertStage='return';
            if(r.fullRide){
              const remaining=(r.vy+Math.sqrt(Math.max(0,r.vy*r.vy+19.62*Math.max(0,r.height))))/9.81;
              returnDur=r.invertReturnDuration=clamp(remaining*.86,.17,dur*.47);
            }
          }
          if(r.invertStage==='return'&&r.invertElapsed>=returnDur){
            r.invertStage='done';r.invertElapsed=returnDur;
          }
          if(r.invertStage==='enter'){
            const u=clamp(r.invertElapsed/entryDur);p=.45*u;arc=smooth(u);
          }else if(r.invertStage==='hold'){p=.50;arc=1;}
          else if(r.invertStage==='return'){const u=clamp(r.invertElapsed/returnDur);p=.50+.50*u;arc=1-smooth(u);}
          else{p=1;arc=0;}
        }
        const eased=p*p*(3-2*p);
        r.trickProgress=p;r.trickDone=p>=1;
        if(r.airTrick==='invert'){
          // A real invert is a layback: expose the slick to the sky, split fins,
          // then pull the board back under the chest. Not a complete roll.
          r.angle=2.77*arc + pop*.16*(1-arc);
          r.airYaw=.32*arc;r.airPitch=.28*arc;
          r.airStyle=arc;
        }else if(r.airTrick==='backflip'){
          // Pitch nose up through a full backflip; half-yaw toward the
          // end to touch down with the tail forward.
          r.airPitch=2*Math.PI*eased;
          const late=clamp((p-.26)/.74);
          r.airYaw=Math.PI*late*late*(3-2*late);
          r.angle=.32*arc;r.airStyle=arc;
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
        if(r.trickDone){r.angle=0;r.airYaw=r.airTrick==='backflip'?Math.PI:0;r.airPitch=0;r.airStyle=0;}
        }
      }
      if (r.y <= surface) {
        if(sea.cfd&&r.vy>0&&r.air>.025){beginWipeout(r,'CAUGHT BY THE LIP');return;}
        if(sea.cfd&&r.air>.04&&sea.aperture(r.x,r.z)>.6){beginWipeout(r,'CAUGHT BY THE LIP');return;}
        const landing = sea.sample(r.x, r.z);
        const landingOff = r.x - sea.ridge(r.z);
        const impact = landing.st + landing.sx * r.vx + landing.sz * r.vz - r.vy;
        if (r.air < 0.18) {
          if(sea.cfd&&sea.data?.trackIncident){beginWipeout(r,'CAUGHT BY THE LIP');return;}
          // The board never cleared the lip; stay on the face, don't tunnel
          // beneath the surface or award a zero-length aerial.
          r.y = surface;r.cfdGround=surface;r.boardVy=0;r.groundLost=false;
          r.height = r.air = r.roll = r.angle = r.vy = r.airPitch = r.airYaw = r.airStyle = r.airPop = 0;
          r.airTrick='';r.invertStage='';r.trickDone=false;
          r.cool = 0.25;
          r.lineTarget = clamp(landingOff, 0.8, 9.8);
          return;
        }
        const foamLanding=sea.cfd?(sea.finished(r.x,r.z)||sea.terminalFoam(r.x,r.z)>.3):r.airType==='closeout'&&sea.lip(r.z).endFoam>.45&&r.x<WALL-.8;
        const outerLanding=sea.cfd?sea.finished(r.x,r.z)&&!!r.launchDiagnostics:landingOff>10.2&&r.x<WALL-1.0&&!!r.launchDiagnostics;
        // A legitimate big outer-section air can land beyond the
        // shoulder in the flats. A correctly aligned board lands cleanly
        // and rides out; an incomplete rotation/hard impact still wipes out.
        const backwardLanding=r.airTrick==='backflip'&&r.trickDone&&Math.cos(r.airYaw)<-.80;
        if ((r.fullRide&&r.airTrick&&!r.trickDone&&r.trickProgress<.88) || impact > 14.0 || (Math.cos(r.angle) < .25 || (!backwardLanding&&Math.cos(r.airYaw)<.30) || Math.cos(r.airPitch)<.30) || (!sea.cfd&&!foamLanding&&!outerLanding&&(landingOff < sea.lip(r.z).contact-.18 || landingOff > 11))) {
          beginWipeout(r,'BAD LANDING');
          return;
        }
        const completed=r.airTrick&&r.trickDone;
        const name=completed?({invert:'INVERT',forward:'AIR FORWARD 360',reverse:'AIR REVERSE 360',roll:'BARREL ROLL',backflip:'BACKFLIP',ars:'ARS'})[r.airTrick]:(r.airType==='closeout'?'AIR':r.airType==='lip'?'LIP AIR':'WEDGE AIR');
        const points=completed?({invert:440,forward:460,reverse:480,roll:410,backflip:650,ars:780})[r.airTrick]:0;
        award((r.airType==='closeout'?'CLOSEOUT ':'')+name,Math.round(r.air*410)+points);
        r.y = surface;r.cfdGround=surface;r.boardVy=0;r.groundLost=false;
        r.lineTarget = clamp(landingOff,sea.lip(r.z).contact,foamLanding?9.7:6.05);
        r.vx*=.45;r.danger=0;
        r.height = r.air = r.roll = r.angle = r.vy = r.airPitch = r.airYaw = r.airStyle = r.airPop = 0;
          r.airTrick='';r.invertStage='';r.trickDone=false;
        if(r.fullRide&&(r.airType==='closeout'||(sea.cfd&&foamLanding)))r.closeoutLanded=true;
        if(outerLanding&&r.fullRide){r.outerLanded=true;r.inTube=false;}
        if(backwardLanding){
          r.surfaceAngle=Math.PI;r.surfaceSpinning=true;r.surfaceOmega=0;
          r.backflipRecovery=.48;r.legTap=.48;
        }
        r.cool = 0.5;
        r.land = 0.52;
        r.boost = clamp(r.boost + 0.26);
      }
    } else {
      if(sea.cfd&&surface-(r.cfdGround??r.y)>(sea.data?.swell==='aframe'?.55:.65)){
        // The lower skin of a genuinely open pocket can rise faster
        // than a saved frame. The earlier reachable-contact check
        // permits this exact case; don't immediately override it with
        // a contradictory lip collision. Resolve through bounded
        // board suspension and the existing depth/time wipeout checks.
        const gap=sea.aperture(r.x,r.z),depth=surface-r.y;
        const recover=sea.data?.trackIncident&&sea.data?.rampGuide&&!r.lip&&gap>1.0&&depth<.76&&r.y+.40<surface+gap-.08;
        if(!recover){beginWipeout(r,'CAUGHT BY THE LIP');return;}
      }
      settleGround(r,dt,surface);
    }
    r.points += dt * r.speed * (r.inTube ? 14 : 2.8);
  }
  const api = { create, startRide, step, spots, clamp };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Line = api;
})(globalThis);
