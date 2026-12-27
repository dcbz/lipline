// Use the same pointer and keyboard event listeners as the browser UI.
// No wave-field queries, hidden thresholds or scripted ramp pilot.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Line=require('./ride');
global.Surf=require('./ocean');const CFD=require('./cfd-wave');CFD.configureScale(Number(process.env.SCALE||2.4));
const dataPath=process.argv[2]||'../baked-bank-top',velPath=process.argv[3]||'../bank-contacts';
const buf=p=>{const b=fs.readFileSync(p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
let data;
if(process.env.PACKED||process.argv.length===2){
 const b=require('node:zlib').gunzipSync(fs.readFileSync(!process.env.PACKED||process.env.PACKED==='1'?__dirname+'/wave-assets/cfd/aframe-107.cfd.gz':process.env.PACKED));data=CFD.decodeBundle(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
}else{
data=JSON.parse(fs.readFileSync(dataPath+'/manifest.json'));
data.frames=data.frames.map(f=>{const id=String(f.frame).padStart(3,'0');return {...f,...CFD.decode(buf(dataPath+'/mesh-'+id+'.bin')),support:new Int16Array(buf(dataPath+'/contact-'+id+'.bin')),aperture:new Uint16Array(buf(dataPath+'/aperture-'+id+'.bin')),top:new Int16Array(buf(dataPath+'/top-'+id+'.bin')),velocity:CFD.decodeVelocity(buf(velPath+'/velocity-'+id+'.bin'))}});
}
data=CFD.prepare(data);data.kind='cfd';data.swell='aframe';{const b=require('node:zlib').gunzipSync(fs.readFileSync('wave-assets/cfd/aframe-107-look.gz'));CFD.decodeLook(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),data);}CFD.activate(data);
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
function run(seed,mode,device,spawn={},go=false,trick=""){
 opt=spawn;
 env.init(seed);let r=env.r(),held=false,drag=false,air=false,peak=0,landing='',launch='',diag=null,launchTime=0,t0=0,cue='',previous=0,started=false,trickPressed=false,secondPressed=false,released=false,initialY=null,maximumSnap=0,holdFrames=0,openAt=0;
 const onLip=()=>device==='touch'?ptr('pointerdown',2,'btnLip',298,640):key('keydown','KeyE');
 const offLip=()=>device==='touch'?ptr('pointerup',2,'btnLip',298,640):key('keyup','KeyE');
 // Time-based barrel, drive/escape down the face, then climb and arm LIP.
 // Uses only visible controls, no condition based on physical state.
 for(let i=0;i<1100;i++){
  now+=1000/90;r=env.r();const t=r.rideTime||0;
  if(r.phase==='ride'&&!r.air&&!air){
   if(!drag){ptr('pointerdown',1,'c');drag=true;}
   if(r.openShoulder&&!openAt)openAt=t;
   if(t>=mode.start&&!started&&go){ptr('pointerdown',3,'btnGo',298,570);started=true;}
   const q=t-mode.start,pumping=q>=0&&q<mode.n*.75;
   const arm=!pumping&&openAt>0&&t>=openAt+mode.delay;
   if(arm&&!held){onLip();held=true;}
   const y=pumping?(q%.75<.35?350:450):arm?450:400;
   ptr('pointermove',1,'c',75,y);
  }
  if(r.air&&!air){
   air=true;launch=r.airType;diag=r.launchDiagnostics;launchTime=r.rideTime;offLip();held=false;
   if(device==='touch'&&drag){ptr('pointerup',1,'c');drag=false;}
   if(device==='keyboard'){key('keyup','KeyS');key('keyup','KeyD');}
  }
  if(r.air&&trick){
    if(!trickPressed&&r.air>.085){
      if(trick==='roll'||trick==='ars')ptr('pointerdown',4,'btnLegs',312,600);
      else {
        if(['forward','reverse','backflip'].includes(trick)){ptr('pointerdown',5,'c',75,400);ptr('pointermove',5,'c',trick==='forward'?25:trick==='reverse'?125:75,trick==='backflip'?450:400);}
        onLip();
      }
      trickPressed=true;
    }
    if(trickPressed&&r.air>.25&&!released&&trick!=='invert'){
      ptr('pointerup',4,'btnLegs',312,600);ptr('pointerup',5,'c',75,400);offLip();released=true;
    }
    if(trick==='invert'&&trickPressed&&!released&&r.air>.43){offLip();released=true;}
    if(trick==='ars'&&trickPressed&&!secondPressed&&r.air>.34){onLip();secondPressed=true;}
    if(r.invertStage==='hold')holdFrames++;
  }
  const prev=r.air,prevY=r.y;env.tick();r=env.r();peak=Math.max(peak,r.height);
  if(!prev&&r.air){initialY=r.y;maximumSnap=Math.max(maximumSnap,Math.abs(r.y-prevY));}

  if(prev&&!r.air){landing=r.event;break;}
  if(r.crash||r.ended)break;
 }
 if(held)offLip();if(go){if(device==='touch')ptr('pointerup',3,'btnGo',298,570);else key('keyup','KeyW');}
 if(drag&&device==='touch')ptr('pointerup',1,'c');
 offLip();ptr('pointerup',4,'btnLegs',312,600);ptr('pointerup',5,'c',75,400);
 return {air,peak,landing,launch,diag,launchTime,reason:r.reason,barrel:r.tube,rideTime:r.rideTime,maximumSnap,holdFrames,rawTime:r.sea.time/CFD.timeScale,rawX:CFD.rawX(r.x),rawZ:CFD.rawZ(r.z),truncated:r.sea.time>=data.frames.at(-1).time*CFD.timeScale-.03||CFD.rawX(r.x)>data.bounds[1]||CFD.rawZ(r.z)>data.bounds[3]};
}


const spawn=data.spawn,route={start:.2,n:3,delay:.35};
for(const seed of [0,1,8,27,88,1024,12245,45931]){
 const r=run(seed,route,'touch',spawn,true);
 assert.ok(r.air&&r.peak>1.0&&r.barrel>1.0&&r.rideTime>3&&r.launchTime>1.8&&!r.reason&&!r.truncated&&/AIR/.test(r.landing)&&r.maximumSnap<.01,JSON.stringify(r));
 console.log('route',seed,JSON.stringify({peak:r.peak,barrel:r.barrel,ride:r.rideTime,rawTime:r.rawTime,snap:r.maximumSnap}));
}
for(const trick of ['invert','forward','reverse','roll','backflip','ars']){
 const r=run(1,route,'touch',spawn,true,trick);
 const expected={invert:'INVERT',forward:'AIR FORWARD 360',reverse:'AIR REVERSE 360',roll:'BARREL ROLL',backflip:'BACKFLIP',ars:'ARS'}[trick];
 assert.ok(r.air&&!r.reason&&!r.truncated&&r.landing.includes(expected)&&r.peak>1.0&&(trick!=='invert'||r.holdFrames>3),JSON.stringify(r));
 console.log('trick',trick,JSON.stringify({landing:r.landing,air:r.air,peak:r.peak,reason:r.reason,truncated:r.truncated,holdFrames:r.holdFrames}));
}
