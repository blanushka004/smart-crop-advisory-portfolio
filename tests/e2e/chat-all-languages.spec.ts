import fs from 'node:fs';
import {test,expect} from './fixtures';
import {languages} from '../../src/lib/languages';
import {translate} from '../../src/lib/translations';
import {validateChatTranslation} from '../../src/lib/chat-language';
import {waitForFarmerApp,setApplicationLanguage,assertNoHorizontalOverflow} from './helpers';

test('all eleven chat languages use live Gemini while app language remains English',async({page})=>{
 test.setTimeout(660000);
 await page.goto('/chat');await waitForFarmerApp(page);await setApplicationLanguage(page,'English','en');
 const assistant=page.getByTestId('farmer-assistant');
 const results:Array<{code:string;status:string;ms:number;text?:string;reason?:string}>=[];
 const save=()=>fs.writeFileSync('docs/e2e-live-chat-all-languages.json',JSON.stringify({checkedAt:new Date().toISOString(),syntheticInputs:true,liveGemini:true,humanNaturalness:'NOT VERIFIED',results},null,2)+'\n');
 for(const language of languages){
  const current=await assistant.getAttribute('data-chat-language')||'en';
  const clear=assistant.getByRole('button',{name:translate(current,'Clear conversation'),exact:true});
  if(await clear.count()){
   await clear.click();await expect(assistant.getByTestId('chat-message-user')).toHaveCount(0);
  }
  await assistant.getByTestId('chat-language-select').click();
  await page.getByRole('option',{name:language.nativeName,exact:true}).click();
  await expect(assistant).toHaveAttribute('data-chat-language',language.code);
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await assistant.locator('textarea').fill('In one sentence, give one precaution for collecting a soil sample before sowing. Do not calculate costs.');
  await expect(assistant.getByTestId('chat-send')).toBeEnabled();
  const started=Date.now();await assistant.getByTestId('chat-send').click();
  let state='pending';
  await expect.poll(async()=>{
   if(await page.getByText(translate(language.code,'AI advice is unavailable. Please retry.'),{exact:true}).count()){state='blocked';return state;}
   const reply=assistant.getByTestId('chat-message-assistant').last();
   if(await reply.getByTestId('chat-message-text').count()&&(await reply.getAttribute('data-translation-status'))==='ready'){state='ready';return state;}
   return state;
  },{timeout:65000}).not.toBe('pending');
  if(state==='blocked'){results.push({code:language.code,status:'BLOCKED',ms:Date.now()-started,reason:'Provider returned the localized safe failure; no fake answer counted.'});save();continue;}
  const text=await assistant.getByTestId('chat-message-assistant').last().getByTestId('chat-message-text').innerText();
  const valid=text.length>20&&validateChatTranslation(text,text,language.code);
  results.push({code:language.code,status:valid?'PASS':'FAIL',ms:Date.now()-started,text});save();
  if(language.code==='te'){
   fs.writeFileSync('docs/e2e-telugu-chat-review.txt',text+'\n','utf8');
   await page.setViewportSize({width:390,height:900});await assertNoHorizontalOverflow(page);
   await page.screenshot({path:'test-results/live-telugu-chat-390.png',fullPage:true});
   await page.setViewportSize({width:1280,height:900});
  }
 }
 expect(results.filter(r=>r.status==='FAIL')).toEqual([]);
 test.skip(results.some(r=>r.status==='BLOCKED'),'At least one live-provider language request was blocked; per-language evidence is retained.');
});
