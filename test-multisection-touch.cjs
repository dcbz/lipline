// Use the same pointer and keyboard event listeners as the browser UI.
// No wave-field queries, hidden thresholds or scripted ramp pilot.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Line=require('./ride');
global.Surf=require('./ocean');const CFD=require('./cfd-wave');CFD.configureScale(Number(process.env.SCALE||2.4));
const packed=process.env.PACKED&&process.env.PACKED!=='1'?process.env.PACKED:__dirname+'/wave-assets/cfd/aframe-multi.cfd.gz';
const bytes=require('node:zlib').gunzipSync(fs.readFileSync(packed));
let data=CFD.decodeBundle(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));if(process.env.META)Object.assign(data,JSON.parse(fs.readFileSync(process.env.META)));
data=CFD.prepare(data);data.kind='cfd';data.swell='aframe';{const b=require('node:zlib').gunzipSync(fs.readFileSync(packed.replace(/\.cfd\.gz$/,'-look.gz')));CFD.decodeLook(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),data);}CFD.activate(data);
const oldStart=Line.startRide;let opt={};
Line.startRide=(...args)=>CFD.bindRide(oldStart(...args),data,opt);
const handlers={},elements=new Map();
const get=id=>{if(!elements.has(id))elements.set(id,{id,hidden:false,textContent:'',style:{},setPointerCapture(){},closest(s){return id.startsWith('btn')?this:null;},classList:{remove(){},add(){},toggle(){}},setAttribute(){},querySelector(){return get(id+'-strong')}});return elements.get(id)};
let now=0;
const env={console,Line,navigator:{maxTouchPoints:5},document:{documentElement:{classList:get("doc").classList},getElementById:get,querySelectorAll:()=>[],addEventListener(){},querySelector:()=>get('nav')},addEventListener:(k,f)=>{(handlers[k]||=[]).push(f)},BreakView:{create:()=>Promise.resolve(()=>{})},requestAnimationFrame(){},localStorage:{getItem:()=>null,setItem(){}},performance:{now:()=>now},innerWidth:390};
vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/heat.js','utf8')+`
this.init=seed=>{state=Line.startRide('wedge',0,seed);playing=true;resetControls();};
this.tick=()=>{controls();Line.step(state,input,1/90);input.lip=lip=false;input.legsTap=legsTap=false;};
this.r=()=>state;this.hudText=()=>{hud(state);return el('centerMsg').textContent};this.controlsState=()=>{controls();return {...input}};
`,env);
const dispatch=(name,e)=>{for(const f of handlers[name]||[])f(e)};
const ptr=(type,id,target,x=75,y=400)=>dispatch(type,{target:get(target),pointerType:'touch',pointerId:id,clientX:x,clientY:y});
const key=(type,code)=>dispatch(type,{code,repeat:false,preventDefault(){}});

function simple(seed,at,go,manual){
 env.init(seed);let r=env.r(),held=false,air=false,peak=0,land=false,didGo=false,diag=null,trace=[],landingRaw=null,landingTime=null,runoutMax=0,runoutEnded=false,guideAt=null;
 if(go){ptr('pointerdown',3,'btnGo',298,570);didGo=true;}
 for(let i=0;i<1300;i++){
  now+=1000/90;r=env.r();const t=r.rideTime||0;
  if(typeof at==='object'&&guideAt===null&&env.hudText()==='BARREL — HOLD GO + LIP')guideAt=t;
  const pressedAt=typeof at==='object'?(guideAt===null?Infinity:guideAt+at.reaction):at;
  if(!air&&!held&&(pressedAt===0||r.phase==='ride'&&t>=pressedAt)){
    ptr('pointerdown',2,'btnLip',298,640);held=true;
    if(manual){ptr('pointerdown',1,'c',75,400);ptr('pointermove',1,'c',75,438);}
  }
  const old=r.air,y=r.y;env.tick();r=env.r();peak=Math.max(peak,r.height||0);
  if(!old&&r.air){air=true;diag=r.launchDiagnostics;assert.ok(Math.abs(r.y-y)<.01);ptr('pointerup',2,'btnLip',298,640);held=false;if(manual)ptr('pointerup',1,'c',75,438);}
  if(old&&!r.air){
    landingRaw=[CFD.rawX(r.x),CFD.rawZ(r.z)];landingTime=r.sea.time/CFD.timeScale;
    land=!r.crash&&landingRaw[0]>=data.bounds[0]&&landingRaw[0]<=data.bounds[1]&&landingRaw[1]>=data.bounds[2]&&landingRaw[1]<=data.bounds[3]&&landingTime<data.frames.at(-1).time-.03;
    if(land){for(let j=0;j<500&&!r.crash&&!r.ended;j++){const x=r.x,z=r.z;now+=1000/90;env.tick();r=env.r();runoutMax=Math.max(runoutMax,Math.hypot(r.x-x,r.z-z));}runoutEnded=r.ended||r.phase==='wash';}
    break;
  }if(r.crash||r.ended)break;
 }
 if(held)ptr('pointerup',2,'btnLip',298,640);if(manual)ptr('pointerup',1,'c',75,438);if(didGo)ptr('pointerup',3,'btnGo',298,570);
 return {seed,at,guideAt,go,manual,air,land,peak,diag,reason:r.reason,tube:r.tube,landingRaw,landingTime,runoutMax,runoutEnded,ride:r.rideTime,cleanExit:r.cleanExit};
}
let landed=0,minAir=Infinity,minRide=Infinity;
for(let n=0;n<15;n++){
 const at=1.6+n*.025,r=simple(44,at,true,false);
 console.log(JSON.stringify({at,air:r.air,land:r.land,peak:r.peak,ride:r.ride,reason:r.reason,landingRaw:r.landingRaw,landingTime:r.landingTime,runoutMax:r.runoutMax,runoutEnded:r.runoutEnded}));
 if(r.land&&r.air&&!r.reason&&r.runoutEnded){
   landed++;minAir=Math.min(minAir,r.peak);minRide=Math.min(minRide,r.ride);
   assert.ok(r.diag.aperture<.4&&r.diag.contactRise>2.1&&(r.diag.faceRamp||r.diag.wedgeRamp));assert.ok(r.runoutMax<.75);
 }
}
console.log('Multi-section actual GO/LIP event timing',JSON.stringify({landed,total:15,minAir,minRide}));
assert.ok(landed>=12&&minAir>1.5&&minRide>4.8);

// Follow the actual visible prompt, not an internal ride clock. A short
// reaction window should map to the previously tested straight GO/LIP line.
for(const reaction of [.12,.20,.28]){
 const r=simple(44,{reaction},true,false);
 console.log('HUD-led approach',JSON.stringify({reaction,guideAt:r.guideAt,air:r.air,land:r.land,peak:r.peak,ride:r.ride,reason:r.reason}));
 assert.ok(r.guideAt!==null&&r.air&&r.land&&r.peak>1.5&&!r.reason&&r.runoutEnded);
}
