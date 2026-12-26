// Use the same pointer and keyboard event listeners as the browser UI.
// No wave-field queries, hidden thresholds or scripted ramp pilot.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Line=require('./ride');
const handlers={},elements=new Map();
const get=id=>{if(!elements.has(id))elements.set(id,{id,hidden:false,textContent:'',style:{},setPointerCapture(){},closest(s){return id.startsWith('btn')?this:null;},classList:{remove(){},add(){},toggle(){}},setAttribute(){},querySelector(){return get(id+'-strong')}});return elements.get(id)};
let now=0;
const env={console,Line,document:{getElementById:get,querySelectorAll:()=>[],addEventListener(){},querySelector:()=>get('nav')},addEventListener:(k,f)=>{(handlers[k]||=[]).push(f)},BreakView:{create:()=>Promise.resolve(()=>{})},requestAnimationFrame(){},localStorage:{getItem:()=>null,setItem(){}},performance:{now:()=>now},innerWidth:390};
vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/heat.js','utf8')+`
this.init=seed=>{state=Line.startRide('wedge',0,seed);playing=true;resetControls();};
this.tick=()=>{controls();Line.step(state,input,1/90);input.lip=lip=false;input.legsTap=legsTap=false;};
this.r=()=>state;this.controlsState=()=>{controls();return {...input}};
`,env);
const dispatch=(name,e)=>{for(const f of handlers[name]||[])f(e)};
const ptr=(type,id,target,x=75,y=400)=>dispatch(type,{target:get(target),pointerType:'touch',pointerId:id,clientX:x,clientY:y});
const key=(type,code)=>dispatch(type,{code,repeat:false,preventDefault(){}});
function run(seed,mode,device){
 env.init(seed);let r=env.r(),held=false,drag=false,air=false,peak=0,landing='',launch='',diag=null,launchTime=0,t0=0,cue='',previous=0,started=false;
 const onLip=()=>device==='touch'?ptr('pointerdown',2,'btnLip',298,640):key('keydown','KeyE');
 const offLip=()=>device==='touch'?ptr('pointerup',2,'btnLip',298,640):key('keyup','KeyE');
 // Hold the air button before the drop is over, then keep it held.
 // All carving is based on elapsed visible ride time only.
 onLip();held=true;
 for(let i=0;i<1100;i++){
  now+=1000/90;r=env.r();const t=r.rideTime||0;
  if(r.phase==='ride'&&!r.air&&!air){
   if(!drag){if(device==='touch')ptr('pointerdown',1,'c');drag=true;}
   const lead=mode==='direct'?.32:mode==='bottom'?.66:mode==='outer'?1.1:mode==='late'?2.1:999;
   const out=mode==='bottom'||mode==='outer';
   if(device==='touch'){
     const x=t<lead&&out?105:75,y=t>=lead&&mode!=='neutral'?450:400;
     ptr('pointermove',1,'c',x,y);
   }else{
     if(t>=lead&&mode!=='neutral'){key('keyup','KeyD');key('keydown','KeyS');}
     else if(out)key('keydown','KeyD');
   }
  }
  if(r.air&&!air){
   air=true;launch=r.airType;diag=r.launchDiagnostics;launchTime=r.rideTime;offLip();held=false;
   if(device==='touch'&&drag){ptr('pointerup',1,'c');drag=false;}
   if(device==='keyboard'){key('keyup','KeyS');key('keyup','KeyD');}
  }
  const prev=r.air;env.tick();r=env.r();peak=Math.max(peak,r.height);
  if(prev&&!r.air){landing=r.event;break;}
  if(r.crash||r.ended)break;
 }
 if(held)offLip();
 if(drag&&device==='touch')ptr('pointerup',1,'c');
 return {air,peak,landing,launch,diag,launchTime,reason:r.reason};
}
let launched=0,total=0,clean=0;
for(const mode of ['direct','bottom','outer','late']){
 let n=0,land=0;
 for(const seed of [0,1,8,27,88,1024,12245,45931]){
  const r=run(seed,mode,'touch');n+=r.air;land+=r.air&&!r.reason;
  if(r.air)assert.ok(r.peak>.5);
 }
 console.log('touch',mode,n,'/8 launches,',land,'landings');
 launched+=n;clean+=land;total+=8;
}
for(const seed of [0,1,27,88]){
 const r=run(seed,'bottom','keyboard');console.log('keyboard',seed,r);
 assert.ok(r.air&&r.peak>.75);
}
let neutral=0;
for(const seed of [0,1,27,88]){const r=run(seed,'neutral','touch');neutral+=r.air;console.log('neutral held',seed,r);if(r.air)assert.ok(r.launch==='closeout'&&r.diag.end>1.28&&r.diag.rise>2.9&&r.launchTime>5,'held input only releases at a real terminal ramp, never on the flat trim line');}
assert.ok(launched/total>=.84&&clean/total>=.72,'simple player timing should reliably reach a real ramp');
console.log({launched,total,clean,neutral});
