// Use the same pointer and keyboard event listeners as the browser UI.
// No wave-field queries, hidden thresholds or scripted ramp pilot.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Line=require('./next/ride');
global.Surf=require('./ocean');const CFD=require('./cfd-wave');CFD.configureScale(Number(process.env.SCALE||2.4));
const packed=process.env.PACKED&&process.env.PACKED!=='1'?process.env.PACKED:__dirname+'/wave-assets/cfd/aframe-sidewash.cfd.gz';
const bytes=require('node:zlib').gunzipSync(fs.readFileSync(packed));
let data=CFD.decodeBundle(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));if(process.env.META)Object.assign(data,JSON.parse(fs.readFileSync(process.env.META)));
data=CFD.prepare(data);data.kind='cfd';data.swell='aframe';{const b=require('node:zlib').gunzipSync(fs.readFileSync(packed.replace(/\.cfd\.gz$/,'-look.gz')));CFD.decodeLook(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),data);}CFD.activate(data);
const oldStart=Line.startRide;let opt={};
Line.startRide=(...args)=>CFD.bindRide(oldStart(...args),data,opt);
const handlers={},elements=new Map();
const get=id=>{if(!elements.has(id))elements.set(id,{id,hidden:false,textContent:'',style:{},setPointerCapture(){},closest(s){return id.startsWith('btn')?this:null;},classList:{remove(){},add(){},toggle(){}},setAttribute(){},querySelector(){return get(id+'-strong')}});return elements.get(id)};
let now=0;
const env={console,Line,document:{getElementById:get,querySelectorAll:()=>[],addEventListener(){},querySelector:()=>get('nav')},addEventListener:(k,f)=>{(handlers[k]||=[]).push(f)},BreakView:{create:()=>Promise.resolve(()=>{})},requestAnimationFrame(){},localStorage:{getItem:()=>null,setItem(){}},performance:{now:()=>now},innerWidth:390};
vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/next/heat.js','utf8')+`
this.init=seed=>{state=Line.startRide('wedge',0,seed);playing=true;resetControls();};
this.tick=()=>{controls();Line.step(state,input,1/90);input.lip=lip=false;input.legsTap=legsTap=false;};
this.r=()=>state;this.controlsState=()=>{controls();return {...input}};
`,env);
const dispatch=(name,e)=>{for(const f of handlers[name]||[])f(e)};
const ptr=(type,id,target,x=75,y=400)=>dispatch(type,{target:get(target),pointerType:'touch',pointerId:id,clientX:x,clientY:y});
const key=(type,code)=>dispatch(type,{code,repeat:false,preventDefault(){}});


function pump(at,duration,lipAfter=false){
 env.init(44);let started=null, released=false, maxE=0, pumps=0, maxSpeed=0, trace=[], land=false, air=false, armed=false;
 for(let i=0;i<950;i++){
  now+=1000/90;let r=env.r(),t=r.rideTime||0;
  if(r.phase==='ride'&&t>=at&&started===null){started=now;ptr('pointerdown',3,'btnGo',298,570);}
  if(started!==null&&!released&&now-started>=duration*1000){ptr('pointerup',3,'btnGo',298,570);released=true;}
  if(lipAfter&&released&&now-started>=duration*1000+lipAfter*1000&&!armed&&r.phase==='ride'){armed=true;ptr('pointerdown',2,'btnLip',298,640);ptr('pointerup',2,'btnLip',298,640);}
  let old=r.air;env.tick();r=env.r();
  maxE=Math.max(maxE,r.pumpEnergy||0);pumps=Math.max(pumps,r.pumps||0);
  if(t>at&&t<at+1.1)maxSpeed=Math.max(maxSpeed,r.speed);
  if(i%18===0&&t>at-.03&&t<at+1.4)trace.push([+t.toFixed(2),+(r.speed||0).toFixed(2),+(r.pumpEnergy||0).toFixed(2),r.pumpStroke]);
  if(!old&&r.air)air=true;if(old&&!r.air)land=!r.crash;
  if(r.crash||r.ended)break;
 }
 let r=env.r();return {at,duration,pumps,maxE,maxSpeed,trace,air,land,reason:r.reason,tube:r.tube,ended:r.ended};
}

// Neutral (no action) versus a correctly timed rail stroke.
const neutral=pump(100,.12);assert.equal(neutral.pumps,0);
for(const at of [.2,.5,.8,1.1,1.4,1.7,2])for(const duration of [.12,1.45]){
 const r=pump(at,duration);assert.equal(r.reason,undefined);assert.ok(r.ended);
 if(duration>1||at>=1.7)assert.ok(r.pumps>0&&r.maxE>0);
}
for(const delay of [.35,.65,.85]){
 const r=pump(1.7,.12,delay);assert.ok(r.pumps>0&&r.air&&r.land&&!r.reason,JSON.stringify(r));
}
console.log('14 clean pump input cases, 3 earned pump-to-air landings');
