// Use the same pointer and keyboard event listeners as the browser UI.
// No wave-field queries, hidden thresholds or scripted ramp pilot.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Line=require('./ride');
global.Surf=require('./ocean');const CFD=require('./cfd-wave');if(process.env.SCALE)CFD.configureScale(Number(process.env.SCALE));
const dataPath=process.argv[2]||'../baked-bank-top',velPath=process.argv[3]||'../bank-contacts';
const buf=p=>{const b=fs.readFileSync(p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
let data;
if(process.env.PACKED){
 const b=require('node:zlib').gunzipSync(fs.readFileSync(process.env.PACKED==='1'?__dirname+'/wave-assets/cfd/bank.cfd.gz':process.env.PACKED));data=CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
}else{
data=JSON.parse(fs.readFileSync(dataPath+'/manifest.json'));
data.frames=data.frames.map(f=>{const id=String(f.frame).padStart(3,'0');return {...f,...CFD.decode(buf(dataPath+'/mesh-'+id+'.bin')),support:new Int16Array(buf(dataPath+'/contact-'+id+'.bin')),aperture:new Uint16Array(buf(dataPath+'/aperture-'+id+'.bin')),top:new Int16Array(buf(dataPath+'/top-'+id+'.bin')),velocity:CFD.decodeVelocity(buf(velPath+'/velocity-'+id+'.bin'))}});
}
data=CFD.prepare(data);data.kind='cfd';CFD.activate(data);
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
 // Hold the air button before the drop is over, then keep it held.
 // All carving is based on elapsed visible ride time only.
 onLip();held=true;if(go){if(device==='touch')ptr('pointerdown',3,'btnGo',298,570);else key('keydown','KeyW');}
 for(let i=0;i<1100;i++){
  now+=1000/90;r=env.r();const t=r.rideTime||0;
  if(r.phase==='ride'&&!r.air&&!air){
   if(!drag){if(device==='touch')ptr('pointerdown',1,'c');drag=true;}
   const lead=(process.env.LONG?({direct:.35,bottom:.50,outer:.70,late:.92})[mode]:({direct:.22,bottom:.33,outer:.45,late:.58})[mode])??999;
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
 if(held)offLip();if(go){if(device==='touch')ptr('pointerup',3,'btnGo',298,570);else key('keyup','KeyW');}
 if(drag&&device==='touch')ptr('pointerup',1,'c');
 return {air,peak,landing,launch,diag,launchTime,reason:r.reason,barrel:r.tube,rideTime:r.rideTime};
}
let launch=0,clean=0,neutral=0,failed=[],maxPeak=0,barrel=0,neutralRide=0;
for(const mode of ['direct','bottom','outer','late']){
 let l=0,c=0;for(const seed of [0,1,8,27,88,1024,12245,45931]){
  const r=run(seed,mode,'touch',process.env.SPAWN?JSON.parse(process.env.SPAWN):{},seed%2===0);l+=r.air;c+=r.air&&!r.reason&&/AIR/.test(r.landing);maxPeak=Math.max(maxPeak,r.peak);if(!r.air||r.reason||!/AIR/.test(r.landing))failed.push({mode,seed,reason:r.reason||(!r.landing?'NO CLEAN LANDING':r.landing),air:r.air});
  if(r.air)assert.ok(r.diag.contactRise>2.65&&r.diag.aperture<.6&&Math.abs(r.diag.height-r.diag.priorY)<.35);
 }
 console.log('touch',mode,l,'/8 launch',c,'clean');launch+=l;clean+=c;
}
for(const seed of [0,1,27,88]){const r=run(seed,'neutral','touch',process.env.SPAWN?JSON.parse(process.env.SPAWN):{},seed%2===0);neutral+=r.air;barrel+=r.barrel;neutralRide+=r.rideTime;}
console.log({launch,clean,neutral,meanBarrel:barrel/4,meanNeutralRide:neutralRide/4,maxPeak,failed});
