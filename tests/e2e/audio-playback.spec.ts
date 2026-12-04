import fs from 'node:fs';
import ts from 'typescript';
import { test, expect } from './fixtures';

test('real WAV playback advances and Stop cancels without a mocked audio API', async ({ page }) => {
  test.info().annotations.push({type:'mock',description:'Synthetic PCM tone and injected generation callback; real HTMLAudioElement playback and Stop.'});
  const pcm = Buffer.alloc(24000 * 2 * 2);
  for (let sample = 0; sample < pcm.length / 2; sample++) pcm.writeInt16LE(Math.round(800 * Math.sin(sample * 2 * Math.PI * 440 / 24000)), sample * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF'); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24); header.writeUInt32LE(48000, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  const audio = 'data:audio/wav;base64,' + Buffer.concat([header, pcm]).toString('base64');
  await page.goto('about:blank');
  await page.setContent('<button id="play">Play</button><button id="stop">Stop</button>');
  const source = ts.transpileModule(fs.readFileSync('src/lib/advice-audio.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText.replace(/export /g, '');
  await page.addScriptTag({ content: source + ';window.QaAdviceAudio = AdviceAudio;' });
  await page.evaluate(audio => {
    const qa = window as any;
    qa.generations = 0;
    qa.player = new qa.QaAdviceAudio((state: string) => { qa.playbackState = state; });
    document.querySelector('#play')!.addEventListener('click', () => qa.player.play(async () => { qa.generations++; return { audio }; }, { cacheKey: 'synthetic-uid\0te\0tone' }));
    document.querySelector('#stop')!.addEventListener('click', () => qa.player.stop());
  }, audio);
  await page.locator('#play').click();
  await expect.poll(() => page.evaluate(() => (window as any).player.audio?.currentTime ?? 0)).toBeGreaterThan(0.05);
  await expect.poll(() => page.evaluate(() => (window as any).playbackState)).toBe('playing');
  await page.locator('#stop').click();
  expect(await page.evaluate(() => (window as any).player.audio)).toBeNull();
  await page.locator('#play').click();
  await expect.poll(() => page.evaluate(() => (window as any).playbackState)).toBe('playing');
  expect(await page.evaluate(() => (window as any).generations)).toBe(1);
  await page.locator('#stop').click();
});

test('retained live Telugu provider WAV downloads and plays through shared audio control', async({page})=>{
  test.info().annotations.push({type:'mock',description:'Local route serves a retained real-provider WAV; browser playback is real, this test does not call the provider.'});
  test.skip(!fs.existsSync('test-results/budget-live-te.wav'),'Run node scripts/verify-budget-speech.cjs first.');
  const bytes=fs.readFileSync('test-results/budget-live-te.wav');
  await page.route('**/budget-speech.wav',route=>route.fulfill({status:200,contentType:'audio/wav',body:bytes}));
  await page.goto('/business');
  const source=ts.transpileModule(fs.readFileSync('src/lib/advice-audio.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText.replace(/export /g,'');
  await page.addScriptTag({content:source+';window.QaAdviceAudio = AdviceAudio;'});
  await page.evaluate(()=>{
    const qa=window as any;
    qa.livePlayer=new qa.QaAdviceAudio((state:string)=>{qa.liveState=state;if(state==='playing')qa.playbackStartMs=performance.now()-qa.playbackStarted;});
    const button=document.createElement('button');button.id='live-wav-play';button.textContent='Play';document.body.appendChild(button);
    button.onclick=()=>{qa.playbackStarted=performance.now();qa.livePlayer.play(async()=>{
      const start=performance.now();const response=await fetch('/budget-speech.wav');const blob=await response.blob();
      qa.downloadMs=performance.now()-start;
      const audio=await new Promise<string>(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.readAsDataURL(blob);});
      return {audio};
    },{cacheKey:'live-synthetic-uid\0te\0budget-warning'});};
  });
  await page.locator('#live-wav-play').click();
  await expect.poll(()=>page.evaluate(()=>(window as any).livePlayer.audio?.currentTime ?? 0)).toBeGreaterThan(0.05);
  const timing=await page.evaluate(()=>({downloadMs:(window as any).downloadMs,playbackStartMs:(window as any).playbackStartMs,audibleHumanVerification:'NOT TESTED',transport:'Retained real provider WAV served by local Playwright route'}));
  fs.writeFileSync('docs/budget-browser-audio.json',JSON.stringify(timing,null,2)+'\n');
  await page.evaluate(()=>(window as any).livePlayer.stop());
  expect(await page.evaluate(()=>(window as any).livePlayer.audio)).toBeNull();
});
