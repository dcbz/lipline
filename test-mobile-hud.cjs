const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const nodes=new Map();const el=id=>{if(!nodes.has(id)){const classes=new Set();nodes.set(id,{style:{},hidden:false,textContent:'',classList:{add(x){classes.add(x)},remove(x){classes.delete(x)},toggle(x,v){v?classes.add(x):classes.delete(x)},contains(x){return classes.has(x)}},setAttribute(){},querySelector(){return this}});}return nodes.get(id)};
function test(touch){const context={console,navigator:{maxTouchPoints:touch?5:0},matchMedia:()=>({matches:touch}),Line:{create:()=>({}),clamp:x=>x},document:{documentElement:{classList:el('doc').classList},getElementById:el,querySelector:()=>el('nav'),querySelectorAll:()=>[],addEventListener(){}},addEventListener(){},BreakView:{create:()=>Promise.resolve(()=>{})},requestAnimationFrame(){},performance:{now:()=>0}};
vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/heat.js','utf8')+'\nthis.test=(cue,held,assist,active,phase="ride",air=0,extra={})=>{input.lipHeld=held;tg.active=active;hud({cue,phase,air,ramp:-1,points:0,boost:0,speed:8,lips:0,lip:held?1:0,rampAssisting:assist,railLoad:0,...extra});}',context);
const t=context.test;t('RAMP AHEAD — CARVE UP + HOLD LIP',false,false,false);assert.equal(el('centerMsg').textContent,touch?'HOLD LIP + PULL DOWN':'RAMP AHEAD — CARVE UP + HOLD LIP');assert.equal(el('joyGuide').hidden,false);
t('LIP ARMED — CARVE UP',true,false,false);assert.equal(el('centerMsg').textContent,touch?'PULL STICK DOWN':'LIP ARMED — CARVE UP');assert.ok(el('joyGuide').classList.contains('armed'));
t('KEEP CARVING — OPEN SHOULDER',true,true,true);assert.equal(el('centerMsg').textContent,touch?'HOLD DOWN — RAMP AHEAD':'KEEP CARVING — OPEN SHOULDER');assert.equal(el('joyGuide').hidden,true);
t('TRIM UNDER THE LIP',false,false,false);assert.equal(el('centerMsg').textContent,'TRIM UNDER THE LIP');
t('CLOSEOUT — STRAIGHT INTO FOAM',false,false,false,'wash');assert.equal(el('joyGuide').hidden,true);assert.equal(el('centerMsg').textContent,'CLOSEOUT — STRAIGHT INTO FOAM');
const long={sea:{cfd:true,data:{sectionRunout:true,rampControl:{wideLanding:true}}},vx:0,vz:8};
t('SIDEWASH DRIVE',false,false,false,'ride',0,long);assert.equal(el('centerMsg').textContent,touch?'HOLD GO — ENTER BARREL':'SIDEWASH DRIVE');
t('SIDEWASH DRIVE',false,false,false,'ride',0,{...long,inTube:true,openBarrel:true,tube:.1});assert.equal(el('centerMsg').textContent,touch?'BARREL — HOLD GO + LIP':'SIDEWASH DRIVE');
t('LIP ARMED — CARVE UP',true,false,false,'ride',0,{...long,tube:1});assert.equal(el('centerMsg').textContent,touch?'HOLD GO + LIP — RAMP AHEAD':'LIP ARMED — CARVE UP');
t('LIP ARMED — CARVE UP',true,false,true,'ride',0,{...long,tube:1});assert.equal(el('centerMsg').textContent,touch?'PULL STICK DOWN':'LIP ARMED — CARVE UP');
t('←  CUT BACK',false,false,false,'ride',0,{...long,danger:.2});assert.equal(el('centerMsg').textContent,'←  CUT BACK');
t('WEDGE AIR  +533',false,false,false,'ride',0,{...long,launchDiagnostics:{},flash:1,event:'WEDGE AIR  +533'});assert.equal(el('centerMsg').textContent,'WEDGE AIR  +533');
}
test(true);test(false);console.log('Touch directions, guide visibility, and safety cues passed');
