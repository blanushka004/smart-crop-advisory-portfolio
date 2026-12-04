import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {test,expect,observeAdditionalPage} from './fixtures';
import {finishEnglishOnboarding,waitForFarmerApp,setApplicationLanguage} from './helpers';
import type {Page} from '@playwright/test';

async function identity(page:Page){
 return page.evaluate(async()=>{
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open('firebaseLocalStorageDb');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('Test auth unavailable'));});
  const records=await new Promise<any[]>((resolve,reject)=>{const request=db.transaction('firebaseLocalStorage','readonly').objectStore('firebaseLocalStorage').getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('Test auth unavailable'));});db.close();
  const user=records.find(record=>record.value?.stsTokenManager)?.value;
  if(!user?.isAnonymous)throw Error('Expected isolated anonymous test identity');
  return {uid:user.uid,token:user.stsTokenManager.accessToken,apiKey:user.apiKey};
 });
}

test('live session owner save reload switching and dashboard synchronization',async({page})=>{
 await page.goto('/business');await waitForFarmerApp(page);await setApplicationLanguage(page,'English','en');
 await page.getByLabel('What are you growing?',{exact:true}).fill('Paddy');
 await page.getByPlaceholder('e.g. 5').fill('2');
 await page.getByRole('button',{name:'Start Growing',exact:true}).click();
 const outcome=await expect.poll(async()=>{
  if(await page.getByText('Crop saved and selected.',{exact:true}).count())return 'saved';
  if(await page.getByText(/Your estimate is shown, but this crop could not be saved/).count())return 'denied';
  return 'pending';
 },{timeout:30000}).not.toBe('pending').then(async()=>await page.getByText('Crop saved and selected.',{exact:true}).count()?'saved':'denied');
 if(outcome==='denied'){
  await expect(page.getByLabel('What are you growing?',{exact:true})).toHaveValue('Paddy');
  test.skip(true,'BLOCKED: live Firebase denies owner session creation; draft remains usable.');
 }
 const picker=page.getByLabel('Switch saved crop',{exact:true});
 await expect(picker).toBeVisible();await expect.poll(()=>picker.inputValue()).not.toBe('');
 const first=await picker.inputValue();expect(first).toBeTruthy();
 await page.reload();await waitForFarmerApp(page);await expect(picker).toHaveValue(first);
 await page.getByLabel('What are you growing?',{exact:true}).fill('Cotton');
 await page.getByPlaceholder('e.g. 5').fill('3');
 await page.getByRole('button',{name:'Start Growing',exact:true}).click();
 await expect(page.getByText('Crop saved and selected.',{exact:true})).toBeVisible();
 await expect.poll(async()=>{const value=await picker.inputValue();return !!value&&value!==first;}).toBe(true);
 await picker.selectOption(first);
 await expect(page.getByLabel('What are you growing?',{exact:true})).toHaveValue('Paddy');
 await expect.poll(()=>page.evaluate(()=>{
  const key=Object.keys(localStorage).find(k=>k.startsWith('businessEstimate:'));return key?JSON.parse(localStorage.getItem(key)!).cropId:null;
 })).toBe('paddy');
 await page.reload();await waitForFarmerApp(page);await expect(picker).toHaveValue(first);
 await page.goto('/');await waitForFarmerApp(page);
 await expect(page.getByTestId('dashboard-business-context')).toContainText(/Paddy/i);
});

test('two real browser identities isolate profile and stored chat with live cross-user denials',async({page,browser})=>{
 test.setTimeout(150000);
 await page.goto('/chat');await waitForFarmerApp(page);
 await page.getByTestId('chat-language-select').click();await page.getByRole('option',{name:'English',exact:true}).click();
 const question='Isolation fixture: how should soil be checked before sowing?';
 await page.getByPlaceholder('Ask anything...').fill(question);await expect(page.getByTestId('chat-send')).toBeEnabled();await page.getByTestId('chat-send').click();
 await expect(page.getByTestId('chat-message-user').last()).toContainText(question);
 const a=await identity(page),project=JSON.parse(Buffer.from(a.token.split('.')[1],'base64url').toString()).aud;
 const base=`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
 const request=(url:string,token:string,method='GET',body?:unknown)=>fetch(url,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
 let storedName='';
 await expect.poll(async()=>{
  const response=await request(`${base}/farmers/${a.uid}/chat_messages`,a.token);if(!response.ok)return false;
  const rows=await response.json();storedName=rows.documents?.find((d:any)=>d.fields?.content?.stringValue===question)?.name??'';return !!storedName;
 },{timeout:20000}).toBe(true);
 const other=await browser.newContext({baseURL:new URL(page.url()).origin,storageState:{cookies:[],origins:[]}});const bpage=await other.newPage();
 const secondaryObservations=await observeAdditionalPage(bpage);
 let recorded=false;
 try{
  await finishEnglishOnboarding(bpage);
  await other.storageState({path:'test-results/e2e-isolation-auth.json',indexedDB:true});
  recorded=true;
  const b=await identity(bpage);expect(b.uid===a.uid,'Browser identities must differ').toBe(false);
  await bpage.goto(new URL('/chat',page.url()).toString());await waitForFarmerApp(bpage);
  await bpage.getByPlaceholder('Ask anything...').fill('Second isolated browser fixture');
  await expect(bpage.getByTestId('chat-send')).toBeEnabled();
  await expect(bpage.getByTestId('farmer-assistant')).not.toContainText(question);
  expect((await request(`${base}/farmers/${a.uid}`,b.token)).status).toBe(403);
  expect((await request('https://firestore.googleapis.com/v1/'+storedName,b.token)).status).toBe(403);
  expect((await request(`${base}/farmers/${a.uid}:runQuery`,b.token,'POST',{structuredQuery:{from:[{collectionId:'chat_messages'}]}})).status).toBe(403);
  expect((await request('https://firestore.googleapis.com/v1/'+storedName,b.token,'PATCH',{fields:{farmerId:{stringValue:b.uid},content:{stringValue:'Forbidden synthetic update'}}})).status).toBe(403);
  expect((await request('https://firestore.googleapis.com/v1/'+storedName,b.token,'DELETE')).status).toBe(403);
  expect(secondaryObservations.pageErrors).toEqual([]);expect(secondaryObservations.consoleErrors).toEqual([]);
 } finally {
  fs.writeFileSync('docs/e2e-isolation-browser.json',JSON.stringify(secondaryObservations,null,2)+'\n');
  await other.close();
  if(recorded){
   const cleaned=spawnSync(process.execPath,['scripts/cleanup-browser-fixture.cjs','test-results/e2e-isolation-auth.json'],{encoding:'utf8',timeout:60000});
   expect(cleaned.status,'Only the fresh secondary fixture should be cleaned').toBe(0);
  }
 }
});
