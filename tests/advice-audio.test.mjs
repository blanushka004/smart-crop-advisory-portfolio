import test from 'node:test';
import assert from 'node:assert/strict';
import { AdviceAudio, stopAdviceAudio } from '../src/lib/advice-audio.ts';
import fs from 'node:fs';
import { adviceAudioCacheKey } from '../src/lib/advice-audio.ts';
const wav=Buffer.alloc(46); wav.write('RIFF'); wav.write('WAVE',8);
const audio='data:audio/wav;base64,'+wav.toString('base64');
test('Stop then Play shares pending generation, while a different UID gets separate work', async () => {
 const previous=globalThis.Audio; const clips=[]; let finishA,finishB,requests=0;
 globalThis.Audio=class {constructor(){clips.push(this);} async play(){this.played=true;}pause(){}removeAttribute(){}load(){}};
 const first=new AdviceAudio(()=>{}), restarted=new AdviceAudio(()=>{}), other=new AdviceAudio(()=>{});
 const a={cacheKey:adviceAudioCacheKey('dedupe-a','te','same answer')};
 try {
   const old=first.play(()=>{requests++;return new Promise(r=>finishA=r);},a);
   first.stop();
   const again=restarted.play(()=>{requests++;return Promise.resolve({audio});},a);
   assert.equal(requests,1);
   const foreign=other.play(()=>{requests++;return new Promise(r=>finishB=r);},{cacheKey:adviceAudioCacheKey('dedupe-b','te','same answer')});
   assert.equal(requests,2);
   finishA({audio}); await old; await again;
   assert.equal(clips.length,0,'old owners must never play after another UID takes ownership');
   finishB({audio}); await foreign; assert.equal(clips.length,1);
 } finally {stopAdviceAudio();globalThis.Audio=previous;}
});
test('Stop invalidates pending generation; no late audio is created', async()=>{
 let complete; const states=[]; const p=new AdviceAudio(s=>states.push(s));
 const task=p.play(()=>new Promise(r=>complete=r)); p.stop(); complete({audio}); await task;
 assert.deepEqual(states.slice(-2),['loading','idle']);
});
test('a stopped completed WAV is reusable, but a different language must generate separately', async()=>{
 const previous=globalThis.Audio; let finish, requests=0; const clips=[];
 globalThis.Audio=class {constructor(){clips.push(this);}async play(){}pause(){}removeAttribute(){}load(){}};
 const player=new AdviceAudio(()=>{}); const te={cacheKey:adviceAudioCacheKey('cache-owner','te','full advice')};
 try {
  const task=player.play(()=>{requests++;return new Promise(r=>finish=r);},te);
  player.stop(); finish({audio}); await task; assert.equal(clips.length,0);
  await player.play(async()=>{requests++;return {audio};},te); assert.equal(requests,1);
  await player.play(async()=>{requests++;return {audio};},{cacheKey:adviceAudioCacheKey('cache-owner','hi','full advice')});
  assert.equal(requests,2);
 } finally {player.stop();globalThis.Audio=previous;}
});
test('new voice owner stops prior playback, and stop releases its URL', async()=>{
 const previous=globalThis.Audio; const clips=[];
 globalThis.Audio=class {constructor(url){this.url=url;clips.push(this);}async play(){this.played=true;}pause(){this.paused=true;}removeAttribute(){this.removed=true;}load(){} };
 try {const first=new AdviceAudio(()=>{}),second=new AdviceAudio(()=>{});
 await first.play(async()=>({audio})); await second.play(async()=>({audio}));
 assert.equal(clips[0].paused,true);assert.equal(clips[0].removed,true);assert.equal(clips[1].played,true);
 await assert.rejects(fetch(clips[0].url)); stopAdviceAudio(); await assert.rejects(fetch(clips[1].url));
 }finally{globalThis.Audio=previous;stopAdviceAudio();}
});
test('invalid WAV and autoplay rejection show failure, never fake playback',async()=>{
 const states=[];const p=new AdviceAudio(s=>states.push(s));await p.play(async()=>({audio:'data:audio/wav;base64,dGVzdA=='}));assert.equal(states.at(-1),'error');
 const previous=globalThis.Audio;
 globalThis.Audio=class {async play(){throw Error('autoplay');}pause(){}removeAttribute(){}load(){}};
 try{await p.play(async()=>({audio}));assert.equal(states.at(-1),'error');}finally{globalThis.Audio=previous;p.stop();}
});
test('replaying mounted advice reuses validated audio without another TTS request',async()=>{
 const previous=globalThis.Audio;let generated=0;
 globalThis.Audio=class {async play(){}pause(){}removeAttribute(){}load(){}};
 const player=new AdviceAudio(()=>{});
 try{await player.play(async()=>{generated++;return{audio};});player.stop();await player.play(async()=>{generated++;return{audio};});assert.equal(generated,1);}
 finally{player.stop();globalThis.Audio=previous;}
});
test('shared advice voice is wired to every required farmer-facing output',()=>{
 for (const file of [
  'src/components/features/chat-interface.tsx',
  'src/app/soil-health/page.tsx',
  'src/components/features/pest-diagnosis-form.tsx',
  'src/app/weather/page.tsx',
 ]) {
  const source=fs.readFileSync(file,'utf8');
  assert.match(source,/import \{ AdviceVoice \}/,file);
  assert.match(source,/<AdviceVoice\s/,file);
  assert.match(source,/stopAdviceAudio\(\)/,file);
 }
});
