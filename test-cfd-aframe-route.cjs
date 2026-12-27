// Use the same pointer and keyboard event listeners as the browser UI.
// No wave-field queries, hidden thresholds or scripted ramp pilot.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Line=require('./ride');
global.Surf=require('./ocean');const CFD=require('./cfd-wave');if(process.env.SCALE)CFD.configureScale(Number(process.env.SCALE));
const dataPath=process.argv[2]||'../baked-bank-top',velPath=process.argv[3]||'../bank-contacts';
const buf=p=>{const b=fs.readFileSync(p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
let data;
if(process.env.PACKED){
 const b=require('node:zlib').gunzipSync(fs.readFileSync(process.env.PACKED==='1'?__dirname+'/wave-assets/cfd/aframe.cfd.gz':process.env.PACKED));data=CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
}else{
data=JSON.parse(fs.readFileSync(dataPath+'/manifest.json'));
data.frames=data.frames.map(f=>{const id=String(f.frame).padStart(3,'0');return {...f,...CFD.decode(buf(dataPath+'/mesh-'+id+'.bin')),support:new Int16Array(buf(dataPath+'/contact-'+id+'.bin')),aperture:new Uint16Array(buf(dataPath+'/aperture-'+id+'.bin')),top:new Int16Array(buf(dataPath+'/top-'+id+'.bin')),velocity:CFD.decodeVelocity(buf(velPath+'/velocity-'+id+'.bin'))}});
}
data=CFD.prepare(data);data.kind='cfd';data.swell='aframe';CFD.activate(data);
const oldStart=Line.startRide;let opt={};
Line.startRide=(...args)=>CFD.bindRide(oldStart(...args),data,opt);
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
function run(seed,mode,device,spawn={},go=false){
 opt=spawn;
 env.init(seed);let r=env.r(),held=false,drag=false,air=false,peak=0,landing='',launch='',diag=null,launchTime=0,t0=0,cue='',previous=0,started=false;
 const onLip=()=>device==='touch'?ptr('pointerdown',2,'btnLip',298,640):key('keydown','KeyE');
 const offLip=()=>device==='touch'?ptr('pointerup',2,'btnLip',298,640):key('keyup','KeyE');
 // Time-based barrel, drive/escape down the face, then climb and arm LIP.
 // Uses only visible controls, no condition based on physical state.
 for(let i=0;i<1100;i++){
  now+=1000/90;r=env.r();const t=r.rideTime||0;
  if(r.phase==='ride'&&!r.air&&!air){
   if(!drag){ptr('pointerdown',1,'c');drag=true;}
   if(t>=mode.escape&&!started&&go){ptr('pointerdown',3,'btnGo',298,570);started=true;}
   if(t>=mode.climb&&!held){onLip();held=true;}
   const y=t<mode.escape?400:t<mode.climb?350:450;
   ptr('pointermove',1,'c',75,y);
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
 if(held)offLip();if(go){if(device==='touch')ptr('pointerup',3,'btnGo',298,570);else key('keyup','KeyW');}
 if(drag&&device==='touch')ptr('pointerup',1,'c');
 return {air,peak,landing,launch,diag,launchTime,reason:r.reason,barrel:r.tube,rideTime:r.rideTime};
}
const results=[];
for(const seed of [0,1,8,27,88,1024,12245,45931]){
 const r=run(seed,{escape:.8,climb:1.3},'touch',{},true);
 assert.ok(r.air&&r.landing.includes('AIR')&&r.peak>4&&r.barrel>2&&r.rideTime>6&&r.launchTime>3.6,JSON.stringify(r));
 results.push(r);
}
let clean=0,big=0,windows=[];
for(const escape of [.8,1.4,2,2.6,3.1,3.5,3.9,4.3,4.7])for(const climb of [escape+.25,escape+.50,escape+.75,escape+1]){
 for(const go of [false,true]){
  const r=run(1,{escape,climb},'touch',{},go);
  if(r.air&&/AIR/.test(r.landing)&&!r.reason){clean++;big+=r.peak>4;windows.push([escape,climb,go,r.peak,r.rideTime]);}
 }
}
assert.ok(clean>=5&&big>=2,JSON.stringify({clean,big,windows}));
let neutral=Line.startRide('wedge',0,1);CFD.bindRide(neutral,data);
for(let i=0;i<1000&&!neutral.crash&&neutral.phase!=='wash';i++)Line.step(neutral,{steer:0},1/90);
assert.ok(neutral.phase==='wash'&&!neutral.crash&&neutral.rideTime>5.1&&neutral.tube>3,JSON.stringify({phase:neutral.phase,ride:neutral.rideTime,tube:neutral.tube}));
console.log({seeds:results.length,peak:results[0].peak,barrel:results[0].barrel,ride:results[0].rideTime,cleanWindows:clean,bigWindows:big,neutralRide:neutral.rideTime,neutralTube:neutral.tube});
