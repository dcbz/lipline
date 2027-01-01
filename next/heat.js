const el = (id) => document.getElementById(id);
const touchHUD=typeof navigator!=='undefined'&&(navigator.maxTouchPoints>0||(typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches));
if(typeof navigator!=='undefined'&&navigator.maxTouchPoints>0)document.documentElement.classList.add('has-touch');
const keys = new Set(),
  tg = { active: false, x: 0, y: 0, id: -1 },
  input = {};
let goPointer=-1, pumpStart=-1;
let mouse = 0,
  mouseAt = -1000,
  lip = false, lipPointer = -1,
  go = false,
  legs = false, legsTap = false, legsPointer = -1,
  playing = false;
let state = Line.create('wedge'),
  clock = 40,
  total = 0,
  waveEnd = 0,
  render,
  pending,changingSwell=false;
let sound,
  volume,
  muted = false;
let handoff=null,heatStorage=null,entryHref=null,hasPlayed=false,leavingHandoff=false,pausedHandoff=false;
try{
  if(typeof SwellTransition!=='undefined'&&typeof location!=='undefined'){
    heatStorage=sessionStorage;handoff=SwellTransition.read(heatStorage,location.href);entryHref=SwellTransition.cleanEntry(location.href,handoff);
    pending=new URL(location.href).searchParams.get('restart')==='1';
  }
}catch{
  if(typeof SwellTransition!=='undefined'&&typeof location!=='undefined'){
    entryHref=SwellTransition.cleanEntry(location.href);pending=new URL(location.href).searchParams.get('restart')==='1';
  }
}
// An expired/copied transition URL without its local heat cannot resume.
// Restore the public entry before the renderer chooses a recording.
if(!handoff&&entryHref&&new URL(location.href).searchParams.has('resume')){
  try{history.replaceState(null,'',entryHref)}catch{}
}
function navigateHandoff(h){
  if(!heatStorage||!SwellTransition.save(heatStorage,h))return false;
  try{location.replace(SwellTransition.nextUrl(h,location.href));return true;}catch{SwellTransition.consume(heatStorage);return false;}
}
function graphicsLost(){return el('c')?.dataset?.graphics==='context-lost';}
function retryGraphics(){
  try{
    const canvas=el('c'),loaded=canvas?.dataset?.recording;
    const recording=loaded||handoff?.recording||SwellTransition.entryRecording(location.href);
    const target=SwellTransition.graphicsRecoveryUrl(entryHref||location.href,recording,playing||pending||!!handoff,canvas?.dataset?.fallback==='1'||!!handoff?.single);
    if(target===location.href)location.reload();else location.replace(target);
    leavingHandoff=true;return true;
  }catch{
    if(el('graphicsMessage'))el('graphicsMessage').textContent='Could not restart safely. Refresh the page to try again.';
    return false;
  }
}
function showGraphicsRecovery(message){
  resetControls();
  if(sound)volume.gain.setTargetAtTime(0,sound.ctx.currentTime,.02);
  if(el('graphicsMessage'))el('graphicsMessage').textContent=message||'Waiting for the graphics device to recover. Your heat is paused.';
  if(el('graphicsRecovery'))el('graphicsRecovery').hidden=false;
}
function hideGraphicsRecovery(){
  if(el('graphicsRecovery'))el('graphicsRecovery').hidden=true;
  resetControls();visual?.reset();simAccumulator=0;last=performance.now();
}
function retryEntry(){
  try{
    const target=SwellTransition.restartUrl(entryHref||location.href);
    el('tag').textContent='Loading the wedge…';
    if(target===location.href)location.reload();else location.replace(target);
    leavingHandoff=true;return true;
  }catch{el('tag').textContent='Could not restart the wedge. Refresh to retry.';return false;}
}
function retryWide(){
  if(!handoff)return retryEntry();
  const h=SwellTransition.fallback(handoff);
  if(navigateHandoff(h)){leavingHandoff=true;return true;}
  // Storage can be unavailable after a mobile process failure. A fresh
  // heat is preferable to trapping the rider on a loading screen.
  return retryEntry();
}
function showLoadingHandoff(failed=false){
  if(!handoff)return;
  el('tag').textContent=failed?'Could not load the swell. Tap Retry.':'LOADING NEXT SWELL…';
  const button=el('btnStart');
  button.disabled=!failed;button.hidden=!failed;
  button.querySelector('strong').textContent=failed?'Retry':'Loading swell…';
  button.querySelector('span').textContent='Return to the wedge · heat score and time saved';
  button.onclick=failed?retryWide:null;
}
function showStartRetry(message){
  el('btnStart').hidden=false;el('btnStart').disabled=false;
  el('tag').textContent=message;
  el('btnStart').querySelector('strong').textContent='Retry';
  el('btnStart').querySelector('span').textContent='Return to the wedge';
  el('btnStart').onclick=retryEntry;
}
function audioStart() {
  if (sound) return;
  try {
    const ctx = new AudioContext();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.loop = true;
    source.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = 850;
    volume = ctx.createGain();
    volume.gain.value = 0;
    source.connect(filter).connect(volume).connect(ctx.destination);
    source.start();
    sound = { ctx, filter };
  } catch {}
}
function resumeHeat(h){
  clock=h.clock;total=h.total;waveEnd=0;playing=true;hasPlayed=true;
  state=Line.startRide('wedge',h.wave,h.seed);
  if(typeof CFDWave!=='undefined'&&CFDWave.source())CFDWave.bindRide(state);
  state.wide=h.wide;
  el('startOverlay').hidden=true;el('hud').hidden=false;resetControls();
  SwellTransition.consume(heatStorage);handoff=null;
  try{history.replaceState(null,'',entryHref||SwellTransition.cleanUrl(location.href,h));}catch{}
  el('btnStart').hidden=false;el('btnStart').disabled=false;el('btnStart').onclick=start;el('btnStart').querySelector('strong').textContent='Ride the wedge';
  el('btnStart').querySelector('span').textContent='40-second heat · repeat the break';
}
function start() {
  audioStart();
  if (!render) {
    pending = true;
    el('tag').textContent = el('c')?.dataset?.loadLabel||'Loading the break…';
    return;
  }
  // Retry resets scoring and controls in the already loaded swell.
  // A recovery single mode still reloads to restore normal rotation.
  if(hasPlayed&&entryHref&&!render.repeatResident&&render.needsNewHeat?.(entryHref)){
    try{el('tag').textContent='Loading the first swell…';location.replace(SwellTransition.restartUrl(entryHref));return;}catch{}
  }
  hasPlayed=true;pending=false;
  playing = true;
  clock = 40;
  total = waveEnd = 0;
  state = Line.startRide('wedge',0,1+Math.floor(Math.random()*65534));
  if(typeof CFDWave!=='undefined'&&CFDWave.source())CFDWave.bindRide(state);
  else if(typeof UnifiedWave!=='undefined')UnifiedWave.bindRide(state);
  el('startOverlay').hidden = true;
  el('hud').hidden = false;
  resetControls();
}
// Replay this ride in memory. Do not bank abandoned points or extend
// the heat, and do not ask the renderer for another recorded swell.
function retryWave(){
  if(!playing||changingSwell||graphicsLost())return;
  const wide=state.wide,wave=state.wave;
  state=Line.startRide('wedge',wave,1+((state.seed??wave)%65534));
  if(typeof CFDWave!=='undefined'&&CFDWave.source())CFDWave.bindRide(state);
  else if(typeof UnifiedWave!=='undefined')UnifiedWave.bindRide(state);
  state.wide=wide;waveEnd=0;resetControls();visual?.reset();hud(state);
}
async function nextWave(advanceRecording=true) {
  if(changingSwell||!playing||graphicsLost())return;
  if(clock<=0){finish();return;}
  if(advanceRecording&&render?.nextRecording&&typeof SwellTransition!=='undefined'){
    const next=render.nextRecording();
    if(next){
      const h=SwellTransition.make({recording:next,clock,total:total+state.points,wave:state.wave+1,seed:1+((state.seed??state.wave)%65534),wide:state.wide,entry:entryHref?new URL(entryHref).search:undefined});
      changingSwell=true;resetControls();el('centerMsg').textContent='LOADING NEXT SWELL';
      if(navigateHandoff(h))return;
      // A browser with storage disabled can always retry its loaded wave.
      changingSwell=false;
    }
  }
  if(advanceRecording&&render?.nextSwell){
    changingSwell=true;resetControls();
    el('centerMsg').textContent='LOADING NEXT SWELL';
    const wasPlaying=playing;
    try{await render.nextSwell();}catch(e){console.warn('Swell transition failed',e);}
    changingSwell=false;if(!wasPlaying||!playing)return;
  }
  total += state.points;
  const wide = state.wide;
  simAccumulator = 0;
  state = Line.startRide('wedge', state.wave + 1,1+((state.seed??state.wave)%65534));
  if(typeof CFDWave!=='undefined'&&CFDWave.source())CFDWave.bindRide(state);
  else if(typeof UnifiedWave!=='undefined')UnifiedWave.bindRide(state);
  state.wide = wide;
  waveEnd = 0;
  lip = legsTap = false;lipPointer=-1;el('btnLip').classList.remove('dn');
}
function finish() {
  playing = false;
  const points = Math.floor(total + state.points);
  let best = points;
  try {
    const name = 'lipline-heat-' + state.key;
    best = Math.max(points, Number(localStorage.getItem(name)) || 0);
    localStorage.setItem(name, best);
  } catch {}
  el('tag').textContent = points.toLocaleString('en-US') + ' pts · Best ' + best.toLocaleString('en-US')+(el('c')?.dataset?.fallback==='1'?' · Backup wedge':'');
  el('btnStart').querySelector('strong').textContent='Retry';
  el('btnStart').querySelector('span').textContent='40-second heat · repeat the break';
  el('hud').hidden = true;
  el('startOverlay').hidden = false;
  state = Line.create('wedge');
  resetControls();
}
el('btnStart').onclick = start;
if(!handoff)el('tag').textContent='LOADING THE WEDGE…';
if(handoff){
  // A killed mobile WebKit renderer may reopen its handoff URL. Try the
  // wide wedge once, then stop and let the player retry rather than loop.
  if(handoff.tries>=1){
    if(SwellTransition.canRecover(handoff)&&retryWide())leavingHandoff=true;
    else{pausedHandoff=true;showLoadingHandoff(true);}
  }else{
    handoff.tries++;SwellTransition.save(heatStorage,handoff);showLoadingHandoff();
  }
}
addEventListener('pointerdown',()=>{
  if(playing){if(!sound)audioStart();if(sound?.ctx.state==='suspended')sound.ctx.resume().catch(()=>{});}
},{passive:true});
function resetControls() {
  simAccumulator = 0;
  keys.clear();
  tg.active = go = lip = legs = legsTap = false;
  legsPointer = lipPointer = goPointer = -1; pumpStart=-1;
  tg.id = -1;
  tg.x = tg.y = mouse = 0;
  el('joy').hidden = true;
  for (const b of document.querySelectorAll('.dn')) b.classList.remove('dn');
}
addEventListener('blur', resetControls);
addEventListener('orientationchange', resetControls);
addEventListener('keydown', (e) => {
  if (!playing||changingSwell||graphicsLost()) return;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyE') lip = true;
  if (e.code === 'KeyF') legsTap = true;
  if (e.code === 'KeyR') retryWave();
  if (e.code === 'KeyN') nextWave(true);
  if (e.code === 'KeyC') state.wide = !state.wide;
  if (e.code === 'KeyM') muted = !muted;
  if (e.code === 'Escape') finish();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('pointerdown', (e) => {
  if (!playing||changingSwell||graphicsLost()) return;
  const button = e.target.closest('button');
  if (button) {
    button.setPointerCapture(e.pointerId);
    button.classList.add('dn');
    if(button.id==='btnGo'){go=true;goPointer=e.pointerId;if(state.phase==='ride'&&!state.air&&!state.crash)pumpStart=state.rideTime;}
    if (button.id === 'btnLip') {lip = true;lipPointer=e.pointerId;}
    if (button.id === 'btnLegs') {legs = legsTap = true; legsPointer=e.pointerId;}
    if (button.id === 'btnR') retryWave();
    if (button.id === 'btnNext') nextWave(true);
    if (button.id === 'btnCam') state.wide = !state.wide;
  } else if (e.pointerType === 'mouse') {lip = true;lipPointer=e.pointerId;}
  else if (e.clientX < innerWidth * 0.55 && !tg.active) {
    Object.assign(tg, { id: e.pointerId, active: true, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    const j = el('joy');
    j.hidden = false;
    j.style.left = tg.ox + 'px';
    j.style.top = tg.oy + 'px';
    el('knob').style.transform = 'none';
    e.target.setPointerCapture(e.pointerId);
  }
});
addEventListener('pointermove', (e) => {
  if (!playing||changingSwell||graphicsLost()) return;
  if (e.pointerType === 'mouse') {
    mouse = Line.clamp((e.clientX / innerWidth - 0.5) * 2.6, -1, 1);
    mouseAt = performance.now();
  } else if (tg.id === e.pointerId) {
    tg.x = Line.clamp((e.clientX - tg.ox) / 50, -1, 1);
    tg.y = Line.clamp((e.clientY - tg.oy) / 50, -1, 1);
    el('knob').style.transform = 'translate(' + tg.x * 42 + 'px,' + tg.y * 42 + 'px)';
  }
});
function release(e) {
  if (e.pointerId === tg.id) {
    tg.id = -1;
    tg.active = false;
    tg.x = tg.y = 0;
    el('joy').hidden = true;
  }
  if(e.pointerId===goPointer){go=false;goPointer=-1;el('btnGo').classList.remove('dn');}
  if(lipPointer===e.pointerId){lipPointer=-1;el('btnLip').classList.remove('dn');}
  if (legsPointer === e.pointerId) {legs=false; legsPointer=-1; el('btnLegs').classList.remove('dn');}
  e.target.classList?.remove('dn');
}
addEventListener('pointercancel', release);
addEventListener('pointerup', release);
addEventListener('lostpointercapture', release);
function controls() {
  const down = (a, b) => keys.has(a) || keys.has(b);
  input.lf = down('KeyA', 'ArrowLeft');
  input.rt = down('KeyD', 'ArrowRight');
  // Centre dead zone, then a continuous remap to full thumb range.
  const axis = v => Math.sign(v) * Line.clamp((Math.abs(v) - 0.12) / 0.88);
  const analog = tg.active ? axis(tg.x) : performance.now() - mouseAt < 500 ? axis(mouse) : 0;
  input.steer = (input.rt ? 1 : 0) - (input.lf ? 1 : 0) || analog;
  // A small vertical thumb movement loads the rail gently, rather than
  // switching straight from neutral to full climb/drop at 13 pixels.
  // Full deflection retains the original responsive bottom turn.
  const v=tg.active?axis(tg.y):0;
  input.railAnalog=tg.active?(v>0?-.90*v:-.50*v):null;
  input.downFace = down('KeyW', 'ArrowUp') || tg.y < -0.26;
  input.up = input.downFace || (go && (state.phase==='paddle'||state.phase==='drop'));
  input.back = down('KeyS', 'ArrowDown') || tg.y > 0.26;
  input.boost = false;
  // Preserve the longer recording's calibrated planing pace without
  // requiring an accelerator button. Manual pump strokes replace it.
  input.trim = !!state.sea?.data?.sectionRunout&&!state.air&&!state.crash;
  input.dive = keys.has('Space'); // a full down-stick must still climb, never duck-dive
  input.lip = lip;
  input.lipHeld = keys.has('KeyE') || lipPointer>=0;
  input.legs = legs || keys.has('KeyF');
  input.legsTap = legsTap;
  // A physical rail pump, never a throttle: down the face, reload
  // the inside rail, then trim. A short tap completes one stroke.
  // Manual steering, an armed ramp, fins or an airborne rider wins.
  const pumpAllowed=state.phase==='ride'&&!state.air&&!state.crash&&!state.lipQueue&&!state.lip&&!input.lip&&!input.lipHeld&&!input.legs&&!input.dive&&!input.downFace&&!input.back&&Math.abs(input.steer)<.14&&Math.abs(input.railAnalog||0)<.14;
  if(!pumpAllowed)pumpStart=-1;
  if(pumpAllowed&&pumpStart>=0){
    let age=state.rideTime-pumpStart;
    if(age>=.72&&go){pumpStart=state.rideTime;age=0;}
    if(age<.72){
      input.railAnalog=age<.28?.48:age<.58?-.62:0;
      input.downFace=age<.28;
      input.back=age>=.28&&age<.58;
      input.up=false;input.trim=false; // pump energy is earned by the measured face work
    }else pumpStart=-1;
  }
}
function hud(r) {
  el('speed').textContent = Math.round((r.sea?.cfd?Math.hypot(r.vx,r.vz):r.speed) * 3.6);
  el('score').textContent = Math.floor(total + r.points).toLocaleString('en-US');
  el('timer').textContent = '00:' + String(Math.ceil(clock)).padStart(2, '0');
  el('power').style.clipPath = 'inset(0 ' + (100 - 100 * Line.clamp((r.pumpEnergy||0)/1.4)) + '% 0 0)';
  const msg = el('centerMsg');
  const guide = el('joyGuide');
  if(guide){guide.hidden=tg.active||!!r.air||!!r.crash||r.phase==='wash'||!!waveEnd;
    guide.classList.toggle('armed', input.lipHeld&&!r.air);}
  msg.textContent = waveEnd ? 'NEXT WAVE' : r.crash ? r.cue||'WIPEOUT' : r.flash ? r.event : r.cue;
  msg.classList.toggle('ready', r.ramp >= 0 && !r.air && !changingSwell);
  const lipButton=el('btnLip');
  lipButton.classList.toggle('ready',r.ramp>=0||(r.air>0&&(!r.airTrick||r.airTrick==='roll'&&!r.trickDone)));
  lipButton.classList.toggle('air',r.air>0);
  lipButton.classList.toggle('armed',!r.air&&(r.lip>0||r.lipQueue>0||input.lipHeld));
  lipButton.setAttribute('aria-label',r.air?'Air trick':'Hold LIP to load the rail and release at ramp contact');
  lipButton.setAttribute('aria-pressed',String(input.lipHeld));
  lipButton.textContent=r.air&&r.airTrick==='invert'&&!r.invertReleased?'RELEASE':
    r.air&&r.airTrick==='roll'&&!r.trickDone?'ARS':
    r.air?(input.downFace?'ROLL':input.back?'BACKFLIP':input.steer<-.32?'FWD 360':input.steer>.32?'REV 360':'INVERT'):r.lip>0||r.lipQueue>0||input.lipHeld?'ARMED':'LIP';
  const pumpButton=el('btnGo'),paddling=r.phase==='paddle'||r.phase==='drop';
  pumpButton.textContent=paddling?'PADDLE':'PUMP';
  pumpButton.setAttribute('aria-label',paddling?'Kick fins to catch the wave':'Pump down then up the face for speed');
  pumpButton.hidden=!!r.air||!!r.crash||r.phase==='wash';
  pumpButton.classList.toggle('ready',!paddling&&!!r.pumpFlash);
  // Give the player a stable, actionable instruction after dropping in.
  if(!waveEnd&&!r.crash&&!r.air&&!r.flash&&r.phase==='ride'&&!r.cue)
    msg.textContent=r.inTube?(r.openBarrel===false?'EXIT CLOSING — DRIVE OUT':(touchHUD?'BARREL — PUMP UP / DOWN':'BARREL — PUMP W / S')):'HOLD LIP TO LOAD THE RAMP';
  if(touchHUD&&!waveEnd&&!r.crash&&!r.air&&!r.flash&&r.phase==='ride'){
    // The long wedge has a tested neutral trim → LIP line. Teach it at
    // barrel entry, before the camera can see the exposed ramp. Don't ask
    // for manual stick input on a line which needs neither a drag nor a tap.
    // Preserve danger cues, post-air feedback and manual rail instructions.
    const longLine=r.sea?.data?.trackIncident&&r.sea.data.rampControl?.wideLanding;
    const neutralLongLine=longLine&&!tg.active&&!r.manualPumpSeen&&!r.launchDiagnostics&&
      !(r.danger>.05)&&!r.surfaceSpinning&&!input.steer;
    if(neutralLongLine){
      if(input.lipHeld||r.lipQueue>0)msg.textContent=r.sea?.data?.sectionRunout?'LIP QUEUED — RAMP AHEAD':'LIP QUEUED — RIDE TO THE RAMP';
      else if(r.inTube&&r.openBarrel!==false)msg.textContent=r.sea?.data?.sectionRunout?'BARREL — TAP LIP FOR AIR':'BARREL — TAP LIP FOR AIR';
      else if(!r.tube)msg.textContent=r.sea?.data?.sectionRunout?'RIDE THE BARREL':'PADDLE IN — TAP LIP ANYTIME';
      else msg.textContent=r.sea?.data?.sectionRunout?'PUMP OR TAP LIP':'DRIVE OUT — TAP LIP';
    }else if(input.lipHeld&&r.rampAssisting)msg.textContent='HOLD DOWN — RAMP AHEAD';
    else if(/^(LIP ARMED|HOLD LIP|RAMP AHEAD|CARVE UP|CLOSEOUT RAMP)/.test(msg.textContent)&&!r.rampAssisting)msg.textContent=input.lipHeld?'PULL STICK DOWN':'HOLD LIP + PULL DOWN';
  }
  if(r.lipQueue>0&&!r.lipQueueActive&&!r.crash&&!r.air&&!r.flash)msg.textContent=r.sea?.data?.sectionRunout?'LIP BUFFERED — RIDE THE FACE':'LIP QUEUED — RIDE THE FACE';
  if(!r.crash&&!r.air&&!r.flash&&!r.lipQueue&&!r.surfaceSpinning&&r.sea?.data?.rampControl?.wideLanding&&r.phase==='ride'&&r.rideTime<1.45&&Math.abs(r.carveEnergy)>.20&&!r.spinCooldown)msg.textContent='RELEASE + TAP FINS TO SPIN';
  if(r.takeoffBuffered&&!r.crash&&!r.air)msg.textContent=r.phase==='ride'?'LIP BUFFERED — DRIVE OUT':'HOLD LIP — CATCHING WAVE';
  const available=!r.crash&&(!r.phase||r.phase==='ride');
  const legButton=el('btnLegs');
  legButton.textContent=r.air?(r.airTrick==='roll'&&!r.trickDone?'ARS':'ROLL'):'FINS';
  legButton.setAttribute('aria-label',r.air?(r.airTrick==='roll'&&!r.trickDone?'Add ARS spin':'Barrel roll'):'Lift fins');
  legButton.classList.toggle('ready', available&&((r.air&&(!r.airTrick||r.airTrick==='roll'&&!r.trickDone))||(!r.air && !r.surfaceSpinning && !r.spinCooldown && Math.abs(r.carveEnergy)>((r.sea?.data?.trackIncident&&r.sea?.data?.rampControl?.wideLanding) ? .20 : .29))));
  legButton.classList.toggle('lifted',r.legs>.45);
  legButton.setAttribute('aria-pressed',String(r.legs>.45));
  if(!r.air&&!r.crash&&!r.flash&&!r.lipQueue&&r.pumpFlash>.05&&r.phase==='ride')msg.textContent='PUMP — SPEED GAINED';
  if(changingSwell)msg.textContent='LOADING NEXT SWELL';
}
let last = 0, simAccumulator = 0;
const STEP = 1 / 90;
const visual=typeof RenderInterpolation!=='undefined'&&typeof CFDWave!=='undefined'?RenderInterpolation.make(CFDWave.frameAt):null;
function loop(now) {
  const dt = Math.min(0.1, (now - last) * 0.001);
  last = now;
  if(graphicsLost()){
    simAccumulator=0;
    if(playing)el('centerMsg').textContent='GRAPHICS PAUSED — WAIT FOR RECOVERY';
    else el('tag').textContent='Graphics paused. Reload if needed.';
    requestAnimationFrame(loop);return;
  }
  if (playing&&!changingSwell) {
    controls();
    clock -= dt;
    simAccumulator += dt;
    while (simAccumulator + 1e-9 >= STEP) {
      visual?.capture(state);
      Line.step(state, input, STEP);
      // Consume the button edge only once when an actual simulation tick runs.
      input.lip = lip = false;
      input.legsTap = legsTap = false;
      simAccumulator -= STEP;
    }
    if(state.ended)waveEnd+=dt;
    if (waveEnd > 0.66) nextWave(!render?.repeatResident);
    hud(state);
    if (clock <= 0) finish();
  }
  const wash = playing
    ? Math.max(Line.clamp(waveEnd * 1.65), .18*Line.clamp((state.closeout-.72)/.28), Line.clamp(1 - state.t * 3) * (state.wave ? 1 : 0))
    : 0;
  el('wash').style.opacity = changingSwell?1:Math.max(wash,Number(el('c')?.dataset?.lensSplash)||0);
  if (sound) {
    const time = sound.ctx.currentTime;
    const level = playing && !muted && !document.hidden ? 0.22 + state.land * 0.32 + wash * 0.35 : 0;
    volume.gain.setTargetAtTime(level, time, 0.09);
    sound.filter.frequency.setTargetAtTime(
      state.crash&&state.crash<1.85?210:400 + state.speed * 75 + state.land * 1500 - state.duck * 1050,
      time,
      0.12,
    );
  }
  if(!changingSwell)render(playing&&visual?visual.view(state,simAccumulator/STEP):state, dt, !playing);
  requestAnimationFrame(loop);
}
document.addEventListener('visibilitychange', () => {
  resetControls();
  visual?.reset();
  simAccumulator=0;
  last = performance.now();
  if (sound && document.hidden) volume.gain.setTargetAtTime(0, sound.ctx.currentTime, 0.02);
});
// Register before renderer construction so a pre-first-frame loss
// also has an HTML escape route. Automatic restoration resumes in memory.
el('btnGraphicsRecovery')&&(el('btnGraphicsRecovery').onclick=retryGraphics);
el('c')?.addEventListener?.('webglcontextlost',()=>showGraphicsRecovery());
el('c')?.addEventListener?.('webglcontextrestored',()=>hideGraphicsRecovery());
if(!leavingHandoff&&!pausedHandoff)BreakView.create(el('c'))
  .then((draw) => {
    if(leavingHandoff)return;
    render = draw;
    const backup=el('c')?.dataset?.fallback==='1';
    if(el('waveStatus'))el('waveStatus').hidden=!backup;
    if(handoff)resumeHeat(handoff);
    else{
      // Remove the transient restart/recovery parameters after the
      // renderer has bound the correct recording, even in fallback.
      if(entryHref)try{history.replaceState(null,'',entryHref)}catch{}
      if(pending)start();else el('tag').textContent=backup?'BACKUP WEDGE · Main swell unavailable. Refresh to try it again.':'THE WEDGE';
    }
    requestAnimationFrame(loop);
  })
  .catch((e) => {
    console.error(e);
    if(leavingHandoff)return;
    if(!e.waveLoad){
      showGraphicsRecovery('Graphics could not start. Restart this swell with the lighter renderer.');
      return;
    }
    if(el('c')?.dataset){
      el('c').dataset.loadStage='WAVE LOAD FAILED';
      el('c').dataset.loadLabel='Could not load the wedge.';
    }
    if(handoff){
      if(SwellTransition.canRecover(handoff)&&retryWide())return;
      showLoadingHandoff(true);return;
    }
    // Initial loading can also fail before a heat handoff exists.
    // Recover once on the known playable earlier wedge, never the
    // retired original recording or a reload loop.
    if(e.waveLoad&&typeof SwellTransition!=='undefined'){
      try{
        const u=new URL(location.href),wanted=SwellTransition.entryRecording(u.href);
        if(wanted&&wanted!==SwellTransition.fallbackRecording){
          const target=SwellTransition.recoveryUrl(entryHref||location.href,pending);
          if(target!==location.href){leavingHandoff=true;location.replace(target);return;}
        }
      }catch{}
    }
    showStartRetry(e.waveLoad?'Could not load the wedge. Tap Retry.':'Could not load the break. Retry or check WebGL.');
  });
