const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const T=require('./swell-transition'),Line=require('./ride');
const source=fs.readFileSync('heat.js','utf8');
const base='https://example.test/lipline/?v=cfd59';
function store(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
async function documentRun(href,storage=store(),{fail=false}={}){
 let next=null,loaded=null,loadedSingle=false;
 const address={href,replace(u){next=u;}};
 const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,{id,hidden:false,textContent:'',style:{},classList:{remove(){},add(){},toggle(){}},setAttribute(){},querySelector(s){return el(id+s)}});return elements.get(id)};
 const CFDWave={source:()=>loaded,bindRide(r){r.recording=loaded;return r}};
 const env={console:{...console,warn(){},error(){}},Line,CFDWave,SwellTransition:T,URL,sessionStorage:storage,location:address,history:{replaceState(_,__,u){address.href=u}},document:{getElementById:el,querySelectorAll:()=>[],querySelector:()=>el('nav'),addEventListener(){}},addEventListener(){},requestAnimationFrame(){},localStorage:{getItem:()=>null,setItem(){}},performance:{now:()=>0},innerWidth:390,Math,Date,Promise};
 env.BreakView={create:async()=>{
   const p=new URL(address.href).searchParams;
   loaded=T.entryRecording(address.href);
   loadedSingle=p.get('single')==='1';
   if(fail){const e=Error('test failure');e.waveLoad=true;throw e;}
   const draw=()=>{};
   draw.needsNewHeat=url=>T.needsNewHeat(loaded,loadedSingle,url);
   if(!loadedSingle)draw.nextRecording=()=>loaded===T.defaultRecording?'aframe-1035':T.defaultRecording;
   return draw;
 }};
 vm.createContext(env);vm.runInContext(source+'\nthis.inspect=()=>({clock,total,playing,points:state.points,wave:state.wave,recording:state.recording,entryHref});this.done=()=>{clock=0;finish()};this.progress=()=>{clock=32;state.points=479};this.advance=nextWave;',env);
 await new Promise(resolve=>setImmediate(resolve));
 return {click:()=>el('btnStart').onclick(),inspect:env.inspect,done:env.done,progress:env.progress,advance:env.advance,location:address,nav:()=>next,loaded:()=>loaded,storage};
}
(async()=>{
 // New normal heat begins wide, successive heavy handoff restores the
 // public URL, and completing that heat then clicking Ride again reloads
 // once to the default wide wave and resets all scoring/time.
 const a=await documentRun(base);assert.equal(a.loaded(),T.defaultRecording);a.click();a.progress();await a.advance();
 assert.match(a.nav(),/swell=aframe-1035/);
 const b=await documentRun(a.nav(),a.storage);assert.equal(b.inspect().recording,'aframe-1035');assert.equal(b.inspect().clock,32);assert.equal(b.inspect().total,479);assert.equal(b.location.href,base);
 b.done();b.click();assert.equal(b.nav(),T.restartUrl(base));
 const c=await documentRun(b.nav(),b.storage);assert.equal(c.loaded(),T.defaultRecording);assert.equal(c.location.href,base);assert.equal(c.inspect().clock,40);assert.equal(c.inspect().total,0);assert.equal(c.inspect().wave,0);assert.ok(c.inspect().playing);c.progress();await c.advance();assert.match(c.nav(),/swell=aframe-1035/);
 // Failed next download preserves the current heat and canonical entry,
 // but recovery single mode is temporary; the next heat tries wide again.
 const d=await documentRun(c.nav(),c.storage,{fail:true});assert.match(d.nav(),/swell=aframe&/);assert.match(d.nav(),/single=1/);
 const e=await documentRun(d.nav(),d.storage);assert.equal(e.inspect().recording,'aframe');assert.equal(e.inspect().clock,32);assert.equal(e.inspect().total,479);assert.equal(e.location.href,base);
 e.done();e.click();assert.equal(e.nav(),T.restartUrl(base));
 const f=await documentRun(e.nav(),e.storage);assert.equal(f.inspect().recording,T.defaultRecording);assert.equal(f.inspect().clock,40);
 // Explicit single and explicit non-default single stay selected.
 for(const url of [base+'&single=1',base+'&volume=cfd&big=1&swell=aframe-1035&single=1']){
   const g=await documentRun(url);g.click();const stem=g.inspect().recording;g.done();g.click();assert.equal(g.nav(),null);assert.equal(g.inspect().recording,stem);assert.equal(g.inspect().clock,40);
 }
 // Explicit non-single starting selection remains the intended starting
 // point after a later wave, rather than always forcing the default.
 const explicit=base+'&volume=cfd&big=1&swell=aframe-1035';
 const g=await documentRun(explicit);g.click();g.progress();await g.advance();const h=await documentRun(g.nav(),g.storage);assert.equal(h.inspect().recording,T.defaultRecording);h.done();h.click();assert.equal(h.nav(),T.restartUrl(explicit));
 // A pasted/stale transition without matching storage never starts at
 // the in-flight recording. The query cannot redirect outside the origin.
 const stale=await documentRun(a.nav(),store());assert.equal(stale.loaded(),T.defaultRecording);assert.equal(stale.location.href,base);
 assert.equal(new URL(T.cleanEntry(base+'&entry='+encodeURIComponent('https://evil.example/'))).origin,'https://example.test');
 // A failed initial recording also uses temporary recovery, preserving
 // the clean default URL and optionally the queued automatic new heat.
 const initial=await documentRun(T.restartUrl(base),store(),{fail:true});
 const recovered=await documentRun(initial.nav(),initial.storage);assert.equal(recovered.inspect().recording,'aframe');assert.equal(recovered.inspect().clock,40);assert.equal(recovered.location.href,base);
 recovered.done();recovered.click();assert.equal(recovered.nav(),T.restartUrl(base));
 console.log('default replay, real handoff state, recovery retry, explicit singles, stale URLs and auto-start pass');
})().catch(e=>{console.error(e);process.exitCode=1});
