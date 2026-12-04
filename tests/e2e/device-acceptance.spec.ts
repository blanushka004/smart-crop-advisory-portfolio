import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {test,expect,observeAdditionalPage} from './fixtures';
import {waitForFarmerApp,setApplicationLanguage,assertNoHorizontalOverflow} from './helpers';
import {translate} from '../../src/lib/translations';
import {languages} from '../../src/lib/languages';

test('Telugu language-first onboarding survives actual browser location and microphone denial',async({browser,baseURL})=>{
 const context=await browser.newContext({baseURL,storageState:{cookies:[],origins:[]}});const page=await context.newPage();
 const observations=await observeAdditionalPage(page);
 let recorded=false;
 try{
  const cdp=await context.newCDPSession(page);
  const target=await cdp.send('Target.getTargetInfo');
  for(const name of ['geolocation','microphone'])await cdp.send('Browser.setPermission',{permission:{name},setting:'denied',origin:baseURL,browserContextId:target.targetInfo.browserContextId});
  await page.goto('/');
  const permissions=await page.evaluate(async()=>Promise.all(['geolocation','microphone'].map(async name=>(await navigator.permissions.query({name:name as PermissionName})).state)));
  expect(permissions).toEqual(['denied','denied']);
  const state=page.getByTestId('onboarding-state');await expect(state).toHaveAttribute('data-step','welcome');
  await context.storageState({path:'test-results/e2e-isolation-auth.json',indexedDB:true});recorded=true;
  await page.getByRole('button',{name:'Use my location',exact:true}).click();
  await expect(state).toHaveAttribute('data-step','language');
  await page.getByTestId('onboarding-language-select').click();
  await page.getByRole('option',{name:languages.find(l=>l.code==='te')!.nativeName,exact:true}).click();
  const t=(key:string)=>translate('te',key);
  await page.getByRole('button',{name:t('Save language'),exact:true}).click();
  await expect(state).toHaveAttribute('data-step','profile');
  await page.getByRole('button',{name:t('Continue'),exact:true}).click();
  await expect(state).toHaveAttribute('data-step','permissions');
  await page.getByRole('button',{name:t('Set up location and microphone'),exact:true}).click();
  await expect(state).toHaveAttribute('data-step','crop');
  await page.getByRole('button',{name:t('Not now'),exact:true}).click();
  await waitForFarmerApp(page);await expect(page.locator('html')).toHaveAttribute('lang','te');
  await page.reload();await waitForFarmerApp(page);await expect(page.locator('html')).toHaveAttribute('lang','te');
  await page.setViewportSize({width:390,height:900});await assertNoHorizontalOverflow(page);
  await page.screenshot({path:'test-results/telugu-denied-onboarding-390.png',fullPage:true});
  expect(observations.pageErrors).toEqual([]);expect(observations.consoleErrors).toEqual([]);
 }finally{
  fs.writeFileSync('docs/e2e-onboarding-browser.json',JSON.stringify(observations,null,2)+'\n');
  await context.close();
  if(recorded){
   const clean=spawnSync(process.execPath,['scripts/cleanup-browser-fixture.cjs','test-results/e2e-isolation-auth.json'],{encoding:'utf8',timeout:60000});
   expect(clean.status).toBe(0);
  }
 }
});

test('live app Telugu Play Stop shares generation and cached replay advances real audio',async({page})=>{
 test.setTimeout(150000);
 // Instrument the real play method while forwarding it unchanged. No audio or
 // speech API, server action, provider reply or network route is mocked.
 await page.addInitScript(()=>{
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   (window as any).__qaRealMedia=this;
   return play.call(this);
  };
 });
 await page.goto('/soil-health');await waitForFarmerApp(page);
 await setApplicationLanguage(page,languages.find(l=>l.code==='te')!.nativeName,'te');
 const t=(key:string)=>translate('te',key);
 const inputs=page.locator('input[type=number]');
 for(const [index,value]of ['12','8','60','6.5'].entries())await inputs.nth(index).fill(value);
 await page.getByRole('button',{name:t('Generate AI Recommendations'),exact:true}).click();
 const play=page.getByRole('button',{name:t('Play advice'),exact:true});
 await expect(play).toBeEnabled({timeout:60000});
 const native=await page.evaluate(()=>speechSynthesis.getVoices().some(v=>v.lang.toLowerCase()==='te-in'));
 if(native){
  await play.click();
  await expect.poll(()=>page.evaluate(()=>performance.getEntriesByName('advice.native-click-to-play').length)).toBeGreaterThan(0);
  await page.getByRole('button',{name:t('Stop'),exact:true}).click();
  expect(await page.evaluate(()=>speechSynthesis.speaking)).toBe(false);
  await test.info().attach('live-speech-path',{body:Buffer.from('Real native te-IN voice available; provider generation verified separately. Human audibility unverified.'),contentType:'text/plain'});
  return;
 }
 let generations=0;
 page.on('request',request=>{if(request.method()==='POST'&&request.url()===page.url())generations++;});
 const started=Date.now();
 const completed=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===page.url(),{timeout:45000});
 await play.click();await page.getByRole('button',{name:t('Stop'),exact:true}).click();
 const response=await completed;await response.finished();
 await expect(play).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).__qaRealMedia??null)).toBeNull();
 await play.click();
 const voiceError=t('Voice playback failed. Press Play to retry; the written advice remains available.');
 const outcome=await expect.poll(()=>page.evaluate(errorText=>{
  if((window as any).__qaRealMedia?.currentTime>0.05)return 'playing';
  return document.body.innerText.includes(errorText)?'failed':'pending';
 },voiceError),{timeout:45000}).not.toBe('pending').then(()=>page.evaluate(()=>(window as any).__qaRealMedia?.currentTime>0.05?'playing':'failed'));
 expect(outcome,'Live generated Telugu speech must play rather than merely dispatch an event').toBe('playing');
 expect(generations,'Stop/replay must share the identical generated request').toBe(1);
 const timing=await page.evaluate(()=>({measures:performance.getEntriesByType('measure').filter(e=>e.name.startsWith('advice.')).map(e=>({name:e.name,durationMs:e.duration})),humanAudibility:'NOT VERIFIED'}));
 const clip=await page.evaluate(async()=>{
  const audio=(window as any).__qaRealMedia as HTMLAudioElement;
  const bytes=new Uint8Array(await(await fetch(audio.src)).arrayBuffer());let text='';
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text);
 });
 fs.writeFileSync('test-results/live-app-te.wav',Buffer.from(clip,'base64'));
 fs.writeFileSync('docs/e2e-live-app-voice.json',JSON.stringify({...timing,generationAndTransferObservedMs:Date.now()-started,providerGenerationRequests:generations},null,2)+'\n');
 await page.getByRole('button',{name:t('Stop'),exact:true}).click();
 expect(await page.evaluate(()=>(window as any).__qaRealMedia.paused)).toBe(true);
 await play.click();await expect.poll(()=>page.evaluate(()=>(window as any).__qaRealMedia?.currentTime??0)).toBeGreaterThan(0.05);
 await page.locator('a[href="/weather"]').first().click();
 await waitForFarmerApp(page);
 expect(await page.evaluate(()=>(window as any).__qaRealMedia.paused)).toBe(true);
});
