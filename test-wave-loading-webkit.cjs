const assert=require('node:assert/strict'),{spawn}=require('child_process');
// Optional actual WebKit release test: set PLAYWRIGHT_MODULE or install playwright.
const {webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const port=Number(process.env.TEST_PORT||18424),srv=process.env.LIPLINE_URL?null:spawn(process.env.PYTHON||'python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:__dirname,stdio:'ignore'});
const base=process.env.LIPLINE_URL||'http://127.0.0.1:'+port+'/?v=load-fault';
(async()=>{const b=await webkit.launch({headless:true,...(process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE}:{})});try{
for(const mode of ['slow','503','explicit','both503']){
 const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Version/16.0 Mobile/15E148 Safari/604.1'});
 const p=await ctx.newPage(),waves=[],nav=[],errors=[];let release;
 const delayed=new Promise(r=>release=r);
 p.on('request',r=>{if(r.url().includes('/wave-assets/cfd/'))waves.push(r.url());if(r.isNavigationRequest()&&r.resourceType()==='document')nav.push(r.url());});
 p.on('pageerror',e=>errors.push(String(e)));
 if(mode!=='explicit')await p.route('**/aframe-multi-normals.gz?*',async r=>{if(mode!=='slow')await r.fulfill({status:503,body:'Unavailable'});else{await delayed;await r.continue();}});
 if(mode==='both503')await p.route('**/aframe-107-normals.gz?*',r=>r.fulfill({status:503,body:'Unavailable'}));
 const inspect=()=>p.evaluate(()=>({tag:document.querySelector('#tag')?.textContent,stage:document.querySelector('#c')?.dataset.loadStage,graphics:document.querySelector('#c')?.dataset.graphics,recording:document.querySelector('#c')?.dataset.recording,loaded:typeof render!=='undefined'&&!!render,playing:typeof playing!=='undefined'&&playing,backup:document.querySelector('#c')?.dataset.fallback,badge:!document.querySelector('#waveStatus')?.hidden}));
 const started=Date.now();await p.goto(mode==='explicit'?base+'&volume=cfd&big=1&swell=aframe-107&single=1':base,{waitUntil:'domcontentloaded'});
 if(mode==='slow'){
  await p.waitForFunction(()=>document.querySelector('#c')?.dataset.loadStage==='DOWNLOADING WAVE DETAIL · 2/3',{},{timeout:60000});
  console.log('SLOW PENDING',Date.now()-started,await inspect());
  await p.locator('#btnStart').tap();
  assert.equal((await inspect()).tag,'DOWNLOADING WAVE DETAIL · 2/3');
  await p.waitForTimeout(2500);const x=await inspect();assert(!x.loaded);assert.equal(x.stage,'DOWNLOADING WAVE DETAIL · 2/3');assert.equal(x.tag,x.stage);console.log('STILL PENDING',Date.now()-started,x);release();
 }
 if(mode==='both503'){
  await p.waitForFunction(()=>/Could not load the wedge/.test(document.querySelector('#tag')?.textContent||''),{},{timeout:90000});
  await p.waitForTimeout(1000);assert.equal(nav.length,2);assert.equal(await p.locator('#btnStart strong').textContent(),'Retry');assert.equal((await inspect()).stage,'WAVE LOAD FAILED');console.log(mode,'BOUNDED FAILURE',await inspect(),nav);await ctx.close();continue;
 }
 await p.waitForFunction(()=>document.querySelector('#c')?.dataset.loadStage==='PLAYABLE',{},{timeout:90000});
 console.log(mode,'READY',Date.now()-started,await inspect(),'URL',p.url(),'NAV',nav);
 assert.equal((await inspect()).recording,mode==='slow'?'aframe-multi':'aframe-107');
  assert.equal(nav.length,mode==='503'?2:1);
 const state=await inspect();assert.equal(state.backup,mode==='503'?'1':'0');assert.equal(state.badge,mode==='503');
 assert.equal(state.tag.startsWith('BACKUP WEDGE'),mode==='503');
 if(!(await inspect()).playing)await p.locator('#btnStart').tap();
 await p.waitForTimeout(500);assert((await inspect()).playing);
 assert.equal(await p.locator('#waveStatus').isVisible(),mode==='503');
 const n=waves.length;await p.locator('#btnR').tap();await p.waitForTimeout(700);assert.equal(waves.length,n);console.log(mode,'RETRY 0 REQUESTS, ERRORS',errors);assert.equal(errors.length,0);
 if(mode==='503'){
  // Combining the two recovery paths must keep the backup visibly named.
  assert(await p.evaluate(()=>{const c=document.querySelector('#c'),gl=c.getContext('webgl2')||c.getContext('webgl');const ext=gl?.getExtension('WEBGL_lose_context');if(!ext)return false;ext.loseContext();return true;}));
  await p.waitForFunction(()=>!document.querySelector('#graphicsRecovery').hidden);
  await p.locator('#btnGraphicsRecovery').tap();await p.waitForURL(/gfx=safe/,{timeout:90000});
  await p.waitForFunction(()=>document.querySelector('#c')?.dataset.loadStage==='PLAYABLE',{},{timeout:90000});
  const safe=await inspect();assert.equal(safe.graphics,'safe');assert.equal(safe.recording,'aframe-107');assert.equal(safe.backup,'1');assert(safe.badge&&safe.playing);
  console.log(mode,'SAFE BACKUP REMAINS LABELLED',safe);
  const retryN=waves.length;await p.locator('#btnR').tap();await p.waitForTimeout(500);assert.equal(waves.length,retryN);
 }
 assert.equal(errors.length,0);await ctx.close();
}
}finally{await b.close();srv?.kill();}})().catch(e=>{console.error(e);srv?.kill();process.exitCode=1});
