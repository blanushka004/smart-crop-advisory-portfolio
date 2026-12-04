if (!process.env.SMART_CROP_TSX_LOADER) {
 const {spawnSync}=require('node:child_process');
 const child=spawnSync(process.execPath,['--import','tsx',__filename],{stdio:'inherit',env:{...process.env,SMART_CROP_TSX_LOADER:'1'}});
 process.exit(child.status ?? 1);
}
require('./windows-readlink.cjs');require('tsx/cjs');
require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});
const fs=require('node:fs');const {performance}=require('node:perf_hooks');
async function main(){
 const report={checkedAt:new Date().toISOString(),syntheticInputs:true,audibleHumanVerification:'NOT TESTED',measurements:[]};
 const start=performance.now();
 const {getSpeech}=require('../src/app/actions.ts');report.actionsImportMs=performance.now()-start;
 for(const run of ['cold','warm']){
  const form=new FormData();form.set('language','te');form.set('text',require('../src/lib/locales/te.json')['Historical survey costs; not adjusted to current prices.']);
  const t=performance.now();const result=await getSpeech(form);const elapsedMs=performance.now()-t;
  const audio=result.audio ?? '';const bytes=audio.startsWith('data:audio/wav;base64,')?Buffer.from(audio.split(',')[1],'base64'):null;
  const valid=bytes?.subarray(0,4).toString()==='RIFF'&&bytes?.subarray(8,12).toString()==='WAVE';
  report.measurements.push({run,serverTotalMs:elapsedMs,validWav:!!valid,bytes:bytes?.length ?? 0});
  if(valid){fs.mkdirSync('test-results',{recursive:true});fs.writeFileSync('test-results/budget-live-te.wav',bytes);}
 }
 fs.writeFileSync('docs/budget-speech-stages.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}
main().catch(()=>{console.log('Speech probe failed; no playback claim.');process.exitCode=1;});
