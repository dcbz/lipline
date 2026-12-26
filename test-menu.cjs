const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
assert.equal((html.match(/data-spot=/g)||[]).length,1);
assert.ok(html.includes('data-spot="wedge"'));
const elements=new Map(),storage=new Map(),created=[];
const el=id=>{if(!elements.has(id))elements.set(id,{id,hidden:false,textContent:'',style:{},classList:{remove(){},toggle(){}},querySelector(){return el(id+'-strong')}});return elements.get(id);};
let raf;
const env={console,Line:{create(key,wave=0){created.push(key);return{key,wave,points:0,wide:false}},startRide(key,wave=0){created.push(key);return{key,wave,phase:'paddle',points:0,wide:false}},clamp:x=>x},document:{getElementById:el,querySelectorAll:()=>[],addEventListener(){},querySelector:()=>el('nav')},addEventListener(){},BreakView:{create:()=>Promise.resolve(()=>{})},requestAnimationFrame:f=>{raf=f},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},performance:{now:()=>0}};
vm.createContext(env);vm.runInContext(fs.readFileSync(__dirname+'/heat.js','utf8')+'\nthis.inspect=()=>({playing,state});this.retry=nextWave;this.end=finish;',env);
Promise.resolve().then(()=>{
 assert.ok(raf);el('btnStart').onclick();
 assert.equal(env.inspect().playing,true);assert.equal(env.inspect().state.key,'wedge');assert.equal(env.inspect().state.phase,'paddle');assert.equal(el('startOverlay').hidden,true);
 env.retry();assert.equal(env.inspect().state.wave,1);assert.equal(env.inspect().state.key,'wedge');assert.equal(env.inspect().state.phase,'paddle');
 env.end();assert.equal(el('btnStart-strong').textContent,'Ride again');assert.equal(el('startOverlay').hidden,false);
 el('btnStart').onclick();assert.equal(env.inspect().state.wave,0);assert.ok(created.every(key=>key==='wedge'));console.log('Single wedge start, retry, finish, restart all passed');
}).catch(e=>{console.error(e);process.exitCode=1;});
