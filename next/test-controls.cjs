// Use the same pointer and keyboard event listeners as the browser UI.
// No wave-field queries, hidden thresholds or scripted ramp pilot.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Line=require('./ride');
global.Surf=require('../ocean');const CFD=require('../cfd-wave');CFD.configureScale(Number(process.env.SCALE||2.4));
const packed=process.env.PACKED&&process.env.PACKED!=='1'?process.env.PACKED:__dirname+'/../wave-assets/cfd/aframe-multi.cfd.gz';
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

// Actual UI input: drag then release, tap FINS. GO can remain pressed.
function spin(at,dx,dy,seconds,go){
 env.init(44);let r=env.r(),held=false,released=false,started=false,complete=false,air=false;
 if(go)ptr('pointerdown',3,'btnGo',298,570);
 for(let i=0;i<1100&&!r.crash&&!r.ended;i++){
  const t=r.rideTime;now+=1000/90;
  if(!held&&r.phase==='ride'&&t>=at){ptr('pointerdown',1,'c',75,400);ptr('pointermove',1,'c',75+dx,400+dy);held=true;}
  if(held&&!released&&t>=at+seconds){ptr('pointerup',1,'c',75+dx,400+dy);ptr('pointerdown',2,'btnLegs',298,600);released=true;}
  if(released&&t>=at+seconds+.65)ptr('pointerup',2,'btnLegs',298,600);
  env.tick();r=env.r();started||=r.surfaceSpinning;complete||=/FORWARD 360|REVERSE 360/.test(r.event);air||=!!r.air;
 }
 ptr('pointerup',1,'c');ptr('pointerup',2,'btnLegs');ptr('pointerup',3,'btnGo');
 return {at,dx,dy,seconds,go,started,complete,air,clean:!r.crash,reason:r.reason||''};
}
const spins=[];
for(const go of [false,true])for(const t of [.6,1.0,1.4,1.8,2.2])for(const [dx,dy] of [[-45,0],[45,0],[0,45],[0,-47]])spins.push(spin(t,dx,dy,.4,go));
for(const go of [false,true]){let a=spins.filter(x=>x.go===go);console.log('Touch spins',JSON.stringify({go,starts:a.filter(x=>x.started).length,completed:a.filter(x=>x.complete&&x.clean&&!x.air).length,clean:a.filter(x=>x.clean).length,total:a.length}));console.log(JSON.stringify(a));}
assert.ok(spins.filter(x=>x.complete&&x.clean&&!x.air).length>=16);
const early=[.25,.6,1.0,1.4,1.8].map(at=>simple(44,at,true,false));
assert.ok(early.every(x=>x.air&&x.land&&!x.reason&&x.runoutEnded));
console.log('Early LIP actual touch launches',early.length);
