const assert=require('node:assert/strict');
// Optional end-to-end WebKit release test. Install Playwright or set
// PLAYWRIGHT_MODULE and PLAYWRIGHT_WEBKIT_EXECUTABLE to an existing runtime.
const {webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {spawn}=require('child_process');
const port=Number(process.env.TEST_PORT||18376);
const srv=process.env.LIPLINE_URL?null:spawn(process.env.PYTHON||'python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:__dirname,stdio:'ignore'});
(async()=>{const b=await webkit.launch({headless:true,...(process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE}:{})});try{
const base=process.env.LIPLINE_URL||'http://127.0.0.1:'+port+'/?v=context-test';
async function scenario(mode,url=base){
const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Version/16.0 Mobile/15E148 Safari/604.1'});
const p=await ctx.newPage(),wave=[],errors=[];p.on('request',r=>{if(r.url().includes('/wave-assets/cfd/'))wave.push(r.url())});p.on('pageerror',e=>{errors.push(String(e));console.log('ERROR',String(e))});
await p.addInitScript(mode=>{const orig=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(...a){const result=orig.apply(this,a);if(this.id==='c'&&a[0].startsWith('webgl')&&result){window.testContext=result;if(mode.startsWith('boot')&&!location.search.includes('gfx=safe')&&!window.testLossScheduled){window.testLossScheduled=true;setTimeout(()=>{window.testLose=result.getExtension('WEBGL_lose_context');window.testLose?.loseContext();},0);}}return result;};},mode);
const inspect=()=>p.evaluate(()=>({phase:typeof state==='undefined'?null:state.phase,clock:typeof clock==='undefined'?null:clock,playing:typeof playing==='undefined'?null:playing,stage:document.querySelector('#c')?.dataset.loadStage,graphics:document.querySelector('#c')?.dataset.graphics,recording:document.querySelector('#c')?.dataset.recording,marker:sessionStorage.getItem('lipline-gpu-boot-v86'),overlay:!document.querySelector('#graphicsRecovery')?.hidden,loaded:typeof render!=='undefined'&&!!render}));
const ready=()=>p.waitForFunction(()=>document.querySelector('#c')?.dataset.loadStage==='PLAYABLE',{},{timeout:90000});
await p.goto(url,{waitUntil:'domcontentloaded'});
if(mode.startsWith('boot')){await p.waitForFunction(()=>!document.querySelector('#graphicsRecovery').hidden);const bootLoss=await inspect();assert.notEqual(bootLoss.stage,'PLAYABLE');console.log(mode,'BOOT LOST',bootLoss);}
else{
await ready();await p.locator('#btnStart').tap();await p.waitForTimeout(650);console.log(mode,'PLAY',await inspect());
assert(await p.evaluate(()=>{window.testLose=testContext.getExtension('WEBGL_lose_context');if(!testLose)return false;testLose.loseContext();return true;}));
}
await p.waitForFunction(()=>!document.querySelector('#graphicsRecovery').hidden);
const lost=await inspect(),count=wave.length;assert(lost.overlay);assert(lost.marker);await p.waitForTimeout(2100);
const still=await inspect();assert.equal(still.clock,lost.clock);assert(still.overlay);console.log(mode,'PAUSED',still);
if(mode.endsWith('restore')){
await p.evaluate(()=>testLose.restoreContext());await ready();await p.waitForTimeout(850);
const back=await inspect();assert(!back.overlay);assert.equal(back.graphics,'mobile');assert.equal(back.marker,null);assert.equal(wave.length,count);if(back.playing)assert(back.clock<lost.clock);
if(!back.playing){await p.locator('#btnStart').tap();await p.waitForTimeout(600);}
assert((await inspect()).playing);console.log(mode,'RESTORED',back);
}else{
await p.locator('#btnGraphicsRecovery').tap();await p.waitForURL(/gfx=safe/,{timeout:90000});await ready();await p.waitForTimeout(600);const safe=await inspect();assert.equal(safe.graphics,'safe');assert.equal(safe.marker,null);assert(!safe.overlay);assert.equal(safe.recording,lost.recording||'aframe-multi');console.log(mode,'SAFE',safe,'requests',wave.length-count);
if(!safe.playing)await p.locator('#btnStart').tap();assert((await inspect()).playing);
}
const beforeRetry=wave.length;await p.locator('#btnR').tap();await p.waitForTimeout(650);assert.equal(wave.length,beforeRetry);assert.equal(errors.length,0);console.log(mode,'RETRY zero requests');await ctx.close();
}
await scenario('ride-restore');await scenario('ride-permanent',base+'&volume=cfd&big=1&swell=aframe-sidewash');await scenario('boot-restore');await scenario('boot-permanent');
}finally{await b.close();srv?.kill();}})().catch(e=>{console.error(e);srv?.kill();process.exitCode=1;});
