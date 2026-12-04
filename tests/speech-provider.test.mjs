import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url); require('tsx/cjs');
const {generateSpeech,speechWav}=require('../src/ai/speech-provider.ts');

test('speech accepts provider PCM and existing WAV without double wrapping',()=>{
 const pcm=Buffer.alloc(24000*2);
 const wav=speechWav(pcm.toString('base64'),'audio/L16;codec=pcm;rate=24000');
 assert.equal(wav.length,pcm.length+44); assert.equal(wav.readUInt32LE(24),24000);
 assert.deepEqual(speechWav(wav.toString('base64'),'audio/wav'),wav);
 for(const [data,mime] of [[pcm,'audio/mp3'],[Buffer.alloc(3),'audio/L16'],[pcm,'audio/L16;rate=16000'],[pcm,'audio/L16;channels=2'],[pcm,'audio/wav']])assert.throws(()=>speechWav(data.toString('base64'),mime));
});

test('speech uses selected language and bounded request; failures do not leak provider text',async()=>{
 const old=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY='test-key';
 const input={text:'పంట ఖర్చు',language:'Telugu',locale:'te-IN'};
 try {
  const result=await generateSpeech(input,async(url,options)=>{
   assert.ok(!url.includes('test-key'));assert.equal(options.headers['x-goog-api-key'],'test-key');
   assert.ok(options.signal instanceof AbortSignal);
   const body=JSON.parse(options.body);assert.match(body.contents[0].parts[0].text,/Telugu \(te-IN\)/);
   assert.deepEqual(body.generationConfig.responseModalities,['AUDIO']);
   return Response.json({candidates:[{content:{parts:[{inlineData:{mimeType:'audio/L16;rate=24000',data:Buffer.alloc(48).toString('base64')}}]}}]});
  });
  assert.ok(result.media.startsWith('data:audio/wav;base64,'));
  await assert.rejects(generateSpeech(input,async()=>new Response('secret farmer text',{status:503})),/^Error: Speech provider HTTP 503$/);
  await assert.rejects(generateSpeech({...input,text:''},async()=>{throw Error('must not call provider');}),/Invalid speech text/);
 } finally {if(old===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=old;}
});
