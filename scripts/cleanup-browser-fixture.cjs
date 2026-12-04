// Only the freshly created anonymous identity in Playwright's isolated setup.
// Never reads a user's normal browser profile or deletes another UID's records.
const fs=require('node:fs');
require('@next/env').loadEnvConfig(process.cwd(),true,{info(){},error(){}});
const file=process.argv[2]||'test-results/e2e-auth.json';
if(!['test-results/e2e-auth.json','test-results/e2e-isolation-auth.json'].includes(file))throw Error('Only isolated Playwright fixture files can be cleaned');
const state=JSON.parse(fs.readFileSync(file,'utf8'));
function decode(x){
 if(x===null || typeof x!=='object')return x;
 if(x?.o)return Object.fromEntries(x.o.map(item=>[item.k,decode(item.v)]));
 if(x?.a)return x.a.map(decode);
 return x?.s??x?.n??x?.b??null;
}
const records=state.origins.flatMap(origin=>origin.indexedDB??[]).filter(db=>db.name==='firebaseLocalStorageDb').flatMap(db=>db.stores).flatMap(store=>store.records);
const users=records.map(record=>record.value??decode(record.valueEncoded)).map(record=>record?.value).filter(value=>value?.stsTokenManager);
if(users.length!==1)throw Error('Expected exactly one isolated browser-test identity');
const user=users[0];let token=user.stsTokenManager.accessToken;
const project=process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());
const created=Number(user.createdAt), captured=fs.statSync(file).mtimeMs;
if(!user.isAnonymous || user.email || user.displayName || claims.sub!==user.uid || claims.aud!==project || !project || created<captured-120000 || created>captured+2000)throw Error('Refusing cleanup: identity is not a fresh isolated anonymous fixture');
const base=`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
const report={checkedAt:new Date().toISOString(),isolatedFreshAnonymousFixture:true,deletedDocuments:0,unqueryableCollections:[],status:'running'};
async function request(url,method='GET',body){return fetch(url,{method,headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});}
async function main(){
 if(claims.exp*1000<Date.now()+60000){
  const refreshed=await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(user.apiKey)}`,{
   method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({grant_type:'refresh_token',refresh_token:user.stsTokenManager.refreshToken}),signal:AbortSignal.timeout(15000),
  });
  if(!refreshed.ok)throw Error('Fixture token refresh failed');
  const fresh=await refreshed.json();if(fresh.user_id!==user.uid)throw Error('Fixture refresh ownership mismatch');
  token=fresh.id_token;headers.Authorization=`Bearer ${token}`;
 }
 for(const collection of ['chat_messages','soil_analyses','diagnoses','expenses','yield_records','crop_sessions']){
  let pageToken='';
  do{
   const response=await request(`${base}/farmers/${user.uid}/${collection}?pageSize=100${pageToken?'&pageToken='+encodeURIComponent(pageToken):''}`);
   if(response.status===403){report.unqueryableCollections.push(collection);break;}
   if(!response.ok)throw Error('Fixture list failed');
   const page=await response.json();
   for(const doc of page.documents??[]){
    const prefix=`projects/${project}/databases/(default)/documents/farmers/${user.uid}/${collection}/`;
    if(!doc.name.startsWith(prefix))throw Error('Out-of-scope fixture path');
    const deleted=await request('https://firestore.googleapis.com/v1/'+doc.name,'DELETE');
    if(!deleted.ok)throw Error('Fixture document cleanup failed');report.deletedDocuments++;
   }
   pageToken=page.nextPageToken??'';
  }while(pageToken);
 }
 const existingProfile=await request(`${base}/farmers/${user.uid}`);
 if(existingProfile.ok){
  const profile=await request(`${base}/farmers/${user.uid}`,'DELETE');
  if(!profile.ok)throw Error('Fixture profile cleanup failed');report.deletedDocuments++;
 } else if(existingProfile.status!==404)throw Error('Fixture profile read failed');
 const auth=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(user.apiKey)}`,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(15000),
 });
 if(!auth.ok)throw Error('Fixture account cleanup failed');
 report.deletedAccounts=1;
 report.status=report.unqueryableCollections.length?'known-records-cleaned; denied collections unverified':'verified';
}
main().catch(()=>{report.status='failed';process.exitCode=1;}).finally(()=>{
 fs.writeFileSync(file.includes('isolation')?'docs/e2e-isolation-cleanup.json':'docs/continuation-browser-cleanup.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report));
});
