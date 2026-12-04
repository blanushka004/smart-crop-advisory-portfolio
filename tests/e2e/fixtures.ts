import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {test as base,expect} from '@playwright/test';
import type {Page} from '@playwright/test';

function clean(value:string) {
 return value.replace(/([?&](?:key|token|access_token)=)[^&\s]+/gi,'$1[redacted]')
  .replace(/AIza[\w-]+/g,'[redacted-key]').replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g,'[redacted-token]')
  .replace(/farmers\/[A-Za-z0-9_-]+/g,'farmers/{uid}').slice(0,700);
}
function safeUrl(value:string){try{const url=new URL(value);return clean(url.origin+url.pathname);}catch{return 'unavailable';}}

export async function observeAdditionalPage(page:Page){
 const report={pageErrors:[] as string[],consoleErrors:[] as string[],failedRequests:[] as unknown[],httpErrors:[] as unknown[],appReady:[] as unknown[]};
 await page.exposeFunction('__qaReportAppReady',(value:unknown)=>report.appReady.push(value));
 page.on('pageerror',error=>report.pageErrors.push(clean(error.message)));
 page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(clean(message.text()));});
 page.on('requestfailed',request=>report.failedRequests.push({url:safeUrl(request.url()),error:clean(request.failure()?.errorText??'unknown')}));
 page.on('response',response=>{if(response.status()>=400)report.httpErrors.push({url:safeUrl(response.url()),status:response.status()});});
 return report;
}

export const test=base.extend<{telemetry:void}>({
 telemetry:[async({page},use,testInfo)=>{
  const report:any={test:testInfo.title,project:testInfo.project.name,baseURL:testInfo.project.use.baseURL,
   networkMode:'Live application network unless this test explicitly installs mocks/routes',console:[],pageErrors:[],failedRequests:[],httpErrors:[],navigations:[],appReady:[],actionRequests:[]};
  await page.exposeFunction('__qaReportAppReady',(value:unknown)=>report.appReady.push(value));
  page.on('pageerror',error=>report.pageErrors.push(clean(error.message)));
  page.on('console',message=>{if(['error','warning'].includes(message.type()))report.console.push({type:message.type(),message:clean(message.text())});});
  page.on('requestfailed',request=>report.failedRequests.push({url:safeUrl(request.url()),method:request.method(),resource:request.resourceType(),error:clean(request.failure()?.errorText??'unknown')}));
  page.on('response',response=>{if(response.status()>=400)report.httpErrors.push({url:safeUrl(response.url()),status:response.status(),resource:response.request().resourceType()});});
  page.on('requestfinished',request=>{
   if(request.method()==='POST'&&request.url().startsWith(String(testInfo.project.use.baseURL))){
    report.actionRequests.push({url:safeUrl(request.url()),elapsedMs:request.timing().responseEnd});
   }
  });
  page.on('domcontentloaded',()=>{void page.evaluate(()=>{
   const nav=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
   return {url:location.origin+location.pathname,domContentLoadedMs:nav?.domContentLoadedEventEnd||performance.now(),responseMs:nav?.responseEnd};
  }).then(value=>report.navigations.push(value)).catch(()=>{});});
  await use();
  report.status=testInfo.status;report.durationMs=testInfo.duration;
  report.mocks=testInfo.annotations.filter(a=>a.type==='mock').map(a=>a.description);
  report.expectedPermissionErrors=report.console.filter((e:any)=>/permission.denied|insufficient permissions/i.test(e.message));
  report.unexpectedConsoleErrors=report.console.filter((e:any)=>e.type==='error'&&!/permission.denied|insufficient permissions/i.test(e.message));
  const run=(process.env.E2E_RUN_ID||'local').replace(/[^a-z0-9_-]/gi,'_');
  const dir=path.join('docs','browser-observations',run);fs.mkdirSync(dir,{recursive:true});
  const filename=crypto.createHash('sha256').update(testInfo.testId).digest('hex').slice(0,16)+'.json';
  fs.writeFileSync(path.join(dir,filename),JSON.stringify(report,null,2)+'\n');
  await testInfo.attach('sanitized-browser-telemetry',{body:Buffer.from(JSON.stringify(report,null,2)),contentType:'application/json'});
  expect(report.pageErrors,'Uncaught browser exceptions').toEqual([]);
  expect(report.unexpectedConsoleErrors,'Unexpected browser-console errors').toEqual([]);
 },{auto:true}],
});
export {expect};
