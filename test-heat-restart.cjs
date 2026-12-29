const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const T=require('./swell-transition'),Line=require('./ride');
const source=fs.readFileSync('heat.js','utf8');
const base='https://example.test/lipline/?v=cfd62';
function store(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
async function documentRun(href,storage=store(),{fail=false,repeatResident=false}={}){
 let next=null,loaded=null,loadedSingle=false;
 const address={href,replace(u){next=u;},reload(){next=this.href;}};
 const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,{id,hidden:false,textContent:'',style:{},classList:{remove(){},add(){},toggle(){}},setAttribute(){},querySelector(s){return el(id+s)}});return elements.get(id)};
 const CFDWave={source:()=>loaded,bindRide(r){r.recording=loaded;return r}};
 const env={console:{...console,warn(){},error(){}},Line,CFDWave,SwellTransition:T,URL,sessionStorage:storage,location:address,history:{replaceState(_,__,u){address.href=u}},document:{getElementById:el,querySelectorAll:()=>[],querySelector:()=>el('nav'),addEventListener(){}},addEventListener(){},requestAnimationFrame(){},localStorage:{getItem:()=>null,setItem(){}},performance:{now:()=>0},innerWidth:390,Math,Date,Promise};
 env.BreakView={create:async()=>{
   const p=new URL(address.href).searchParams;
   loaded=T.entryRecording(address.href);
   loadedSingle=p.get('single')==='1';
   if(fail){const e=Error('test failure');e.waveLoad=true;throw e;}
   const draw=()=>{};
   draw.needsNewHeat=url=>T.needsNewHeat(loaded,loadedSingle,url);draw.repeatResident=repeatResident;
   if(!loadedSingle)draw.nextRecording=()=>loaded===T.defaultRecording?'aframe-1035':T.defaultRecording;
   return draw;
 }};
 vm.createContext(env);vm.runInContext(source+'\nthis.inspect=()=>({clock,total,playing,points:state.points,wave:state.wave,recording:state.recording,entryHref});this.done=()=>{clock=0;finish()};this.progress=()=>{clock=32;state.points=479};this.advance=nextWave;this.retry=retryWave;this.auto=()=>nextWave(!render?.repeatResident);this.hudTransition=()=>{waveEnd=1;hud(state)};',env);
 await new Promise(resolve=>setImmediate(resolve));
 return {label:()=>el('btnStartstrong').textContent,tag:()=>el('tag').textContent,click:()=>el('btnStart').onclick?.(),disabled:()=>el('btnStart').disabled,hidden:()=>el('btnStart').hidden,retry:env.retry,auto:env.auto,inspect:env.inspect,done:env.done,progress:env.progress,advance:env.advance,hudTransition:env.hudTransition,center:()=>el("centerMsg").textContent,location:address,nav:()=>next,loaded:()=>loaded,storage};
}
(async()=>{
 // New normal heat begins wide, successive heavy handoff restores the
 // public URL, and completing that heat then clicking Retry reuses the resident
 // wave immediately and resets all scoring/time.
 const a=await documentRun(base);assert.equal(a.loaded(),T.defaultRecording);a.click();a.progress();await a.advance();
 assert.match(a.nav(),/swell=aframe-1035/);a.hudTransition();assert.equal(a.center(),'LOADING NEXT SWELL');
 const b=await documentRun(a.nav(),a.storage);assert.equal(b.inspect().recording,'aframe-1035');assert.equal(b.inspect().clock,32);assert.equal(b.inspect().total,479);assert.equal(b.location.href,base);
 b.done();assert.equal(b.label(),'Retry');b.click();assert.equal(b.nav(),null);assert.equal(b.inspect().recording,'aframe-1035');assert.equal(b.inspect().clock,40);assert.equal(b.inspect().total,0);assert.equal(b.inspect().wave,0);assert.ok(b.inspect().playing);
 const c=await documentRun(base);c.click();c.progress();await c.advance();assert.match(c.nav(),/swell=aframe-1035/);
 // Phone: repeating a completed wave and tapping retry must never
 // call location.replace or load another recording.
 const mobile=await documentRun(base,store(),{repeatResident:true});mobile.click();
 for(let i=0;i<5;i++){mobile.progress();await mobile.auto();assert.equal(mobile.nav(),null);assert.equal(mobile.inspect().recording,T.defaultRecording);assert.equal(mobile.inspect().clock,32);}
 assert.equal(mobile.inspect().wave,5);assert.equal(mobile.inspect().total,5*479);
 mobile.progress();mobile.retry();assert.equal(mobile.nav(),null);assert.equal(mobile.inspect().points,0);assert.equal(mobile.inspect().clock,32);assert.equal(mobile.inspect().wave,5);assert.equal(mobile.inspect().total,5*479);
 mobile.done();mobile.click();assert.equal(mobile.nav(),null);assert.equal(mobile.inspect().clock,40);assert.equal(mobile.inspect().total,0);
 // Only a deliberate Next Swell requests navigation.
 mobile.progress();await mobile.advance();assert.match(mobile.nav(),/swell=aframe-1035/);
 const rotated=await documentRun(mobile.nav(),mobile.storage,{repeatResident:true});
 assert.equal(rotated.inspect().recording,'aframe-1035');rotated.done();rotated.click();assert.equal(rotated.nav(),null);assert.equal(rotated.inspect().clock,40);
 // An unavailable heavy swell resumes the saved heat on the approved
 // wide wedge (single mode for the remainder), never the original.
 const d=await documentRun(c.nav(),c.storage,{fail:true});
 assert.match(d.nav(),/swell=aframe-107&/);assert.match(d.nav(),/single=1/);assert.equal(d.label(),'Loading swell…');assert.equal(d.hidden(),true);assert.equal(d.disabled(),true);
 const e=await documentRun(d.nav(),d.storage);assert.equal(e.inspect().recording,T.fallbackRecording);assert.equal(e.inspect().clock,32);assert.equal(e.inspect().total,479);assert.equal(e.location.href,base);
 e.done();assert.equal(e.label(),'Retry');e.click();assert.equal(e.nav(),T.restartUrl(base));
 const f=await documentRun(e.nav(),e.storage);assert.equal(f.inspect().recording,T.defaultRecording);assert.equal(f.inspect().clock,40);
 // If wide recovery fails too, do not automatically navigate again.
 // Retry is visible and retries wide with the exact saved heat.
 f.progress();await f.advance();
 const bad=await documentRun(f.nav(),f.storage,{fail:true});
 const failedWide=await documentRun(bad.nav(),bad.storage,{fail:true});
 assert.equal(failedWide.nav(),null);assert.equal(failedWide.label(),'Retry');assert.match(failedWide.tag(),/Tap Retry/);
 failedWide.click();assert.match(failedWide.nav(),/swell=aframe-107/);assert.notEqual(failedWide.nav(),failedWide.location.href);
 const ok=await documentRun(failedWide.nav(),failedWide.storage);
 assert.equal(ok.inspect().recording,T.fallbackRecording);assert.equal(ok.inspect().clock,32);assert.equal(ok.inspect().total,479);
 // A killed page can reload its handoff; one automatic wide recovery
 // is permitted, but a killed recovery must present Retry without a loop.
 const killed=await documentRun(f.nav(),store());
 assert.equal(killed.loaded(),T.defaultRecording);
 const k=await documentRun(base);k.click();k.progress();await k.advance();
 const killedState=T.read(k.storage,k.nav());killedState.tries=1;T.save(k.storage,killedState);
 const killedHeavy=await documentRun(k.nav(),k.storage);
 assert.match(killedHeavy.nav(),/swell=aframe-107/);
 const kh=T.read(k.storage,killedHeavy.nav());kh.tries=1;T.save(k.storage,kh);
 const killedWide=await documentRun(killedHeavy.nav(),k.storage);
 assert.equal(killedWide.nav(),null);assert.equal(killedWide.label(),'Retry');
 killedWide.click();assert.match(killedWide.nav(),/swell=aframe-107/);
 const recoveredKilled=await documentRun(killedWide.nav(),k.storage);
 assert.equal(recoveredKilled.inspect().recording,T.fallbackRecording);assert.equal(recoveredKilled.inspect().total,479);
 // Explicit single and explicit non-default single stay selected.
 for(const url of [base+'&single=1',base+'&volume=cfd&big=1&swell=aframe-1035&single=1']){
   const g=await documentRun(url);g.click();const stem=g.inspect().recording;g.done();g.click();assert.equal(g.nav(),null);assert.equal(g.inspect().recording,stem);assert.equal(g.inspect().clock,40);
 }
 // A rotating entry can immediately retry its current approved swell.
 // Refresh/share still preserves the original explicit entry.
 const explicit=base+'&volume=cfd&big=1&swell=aframe-1035';
 const g=await documentRun(explicit);g.click();g.progress();await g.advance();const h=await documentRun(g.nav(),g.storage);assert.equal(h.inspect().recording,T.defaultRecording);h.done();h.click();assert.equal(h.nav(),null);assert.equal(h.inspect().recording,T.defaultRecording);assert.equal(h.inspect().clock,40);assert.equal(h.location.href,explicit);
 // A pasted/stale transition without matching storage never starts at
 // the in-flight recording. The query cannot redirect outside the origin.
 const stale=await documentRun(a.nav(),store());assert.equal(stale.loaded(),T.defaultRecording);assert.equal(stale.location.href,base);
 assert.equal(new URL(T.cleanEntry(base+'&entry='+encodeURIComponent('https://evil.example/'))).origin,'https://example.test');
 // A failed initial high-resolution recording recovers once to the
 // approved previous wedge. If that also fails, show a real Retry.
 const initial=await documentRun(T.restartUrl(base),store(),{fail:true});
 assert.match(initial.nav(),/swell=aframe-107/);assert.match(initial.nav(),/single=1/);
 const recovered=await documentRun(initial.nav(),initial.storage);
 assert.equal(recovered.inspect().recording,T.fallbackRecording);assert.equal(recovered.inspect().clock,40);assert.equal(recovered.location.href,base);
 const failInitialWide=await documentRun(initial.nav(),initial.storage,{fail:true});
 assert.equal(failInitialWide.nav(),null);assert.equal(failInitialWide.label(),'Retry');
 failInitialWide.click();const retry=await documentRun(failInitialWide.nav(),failInitialWide.storage);
 assert.equal(retry.inspect().recording,T.defaultRecording);assert.equal(retry.inspect().clock,40);
 console.log('default replay, real handoff state, recovery retry, explicit singles, stale URLs and auto-start pass');
})().catch(e=>{console.error(e);process.exitCode=1});
