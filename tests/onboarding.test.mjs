import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import * as languages from '../src/lib/languages.ts';

function harness(profile=null) {
 const slots=[],effects=[],writes=[],geo=[],navigation=[],media=[],storage=new Map();let cursor=0,dirty=false,tree;
 const state={user:{uid:'alice'},profile};
 const react={
  createContext:()=>({Provider:'LocationProvider'}),useContext:()=>null,
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],v=>{const next=typeof v==='function'?v(slots[i]):v;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true;}}];},
  useRef(v){const i=cursor++;return slots[i]??={current:v};},
  useMemo(fn,deps){const i=cursor++;if(!slots[i]||deps.some((d,n)=>!Object.is(d,slots[i].deps[n])))slots[i]={deps,value:fn()};return slots[i].value;},
  useCallback(fn,deps){return react.useMemo(()=>fn,deps);},
  useEffect(fn,deps){const i=cursor++;if(!slots[i]||deps.some((d,n)=>!Object.is(d,slots[i].deps[n]))){const old=slots[i];slots[i]={deps};effects.push(()=>{old?.cleanup?.();slots[i].cleanup=fn();});}},
 };react.default=react;
 const db={},auth={},jsx=(type,props)=>({type,props}),toast=()=>{};
 const persist=async(path,data)=>writes.push({path,data});
 const mocks={react,'react/jsx-runtime':{jsx,jsxs:jsx},
 '@/firebase':{useUser:()=>({user:state.user,isUserLoading:false}),useFirestore:()=>db,useAuth:()=>auth,useDoc:()=>({data:state.profile,isLoading:false}),useMemoFirebase:react.useMemo},
 'firebase/firestore':{doc:(_, ...p)=>p.join('/'),setDoc:persist},
 '@/firebase/non-blocking-updates':{setDocumentNonBlocking:persist},
 '@/lib/languages':languages,'@/lib/browser-translations':{useBrowserTranslation:()=>key=>key},'@/hooks/use-toast':{useToast:()=>({toast})},
 };
 const code=ts.transpileModule(fs.readFileSync('src/components/features/permissions-manager.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText;
 const out={};new Function('require','exports','navigator','localStorage','document','fetch','window',code)(name=>mocks[name]??new Proxy({},{get:(_,k)=>k}),out,{geolocation:{getCurrentPosition:(ok,fail)=>geo.push({ok,fail})},mediaDevices:{getUserMedia:async constraints=>{media.push(constraints);return{getTracks:()=>[{stop(){}}]};}}},{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},{documentElement:{}},async()=>({ok:true,json:async()=>({address:{state:'Telangana'}})}),{location:{reload(){},assign:path=>navigation.push(path)}});
 function render(){for(let n=0;n<30;n++){dirty=false;cursor=0;tree=out.PermissionsManager({children:'app'});effects.splice(0).forEach(f=>f());if(!dirty)return tree;}throw Error('Unstable render');}
 function all(node,predicate){if(!node||typeof node!=='object')return [];return [...(predicate(node)?[node]:[]),...[node.props?.children].flat(Infinity).flatMap(c=>all(c,predicate))];}
 const dialog=()=>all(render(),n=>n.type==='AlertDialog'&&n.props.open)[0];
 return {state,writes,geo,media,navigation,storage,render,dialog,
  click(label){const b=all(dialog(),n=>['Button','AlertDialogAction'].includes(n.type)&&[n.props.children].flat().includes(label))[0];assert.ok(b,'button '+label);b.props.onClick({preventDefault(){}});render();},
  choose(code){all(dialog(),n=>n.type==='Select')[0].props.onValueChange(code);render();},
  async flush(){await new Promise(r=>setImmediate(r));render();},
  unmount(){slots.forEach(s=>s?.cleanup?.());},
 };
}
test('first use requests location only after explicit consent, confirms suggested native language, then profile',async()=>{
 const h=harness();h.render();assert.equal(h.geo.length,0);
 h.click('Use my location');assert.equal(h.geo.length,1);
 await h.geo[0].ok({coords:{latitude:17,longitude:78}});await h.flush();
 assert.ok(JSON.stringify(h.dialog()).includes('తెలుగు'));
 assert.equal(h.writes.some(w=>w.data.preferredLanguage),false);
 h.click('Continue');assert.equal(h.storage.get('preferredLanguageCode:alice'),'te');
 assert.ok(JSON.stringify(h.dialog()).includes('farmer-name'));
 h.click('Continue');await h.flush();
 assert.equal(h.writes.at(-1).data.name,'');
 assert.equal(h.writes.at(-1).data.nameConfirmedBy,'alice');
 assert.ok(JSON.stringify(h.dialog()).includes('Set up optional features'));
 h.click('Continue without setup');
 assert.ok(JSON.stringify(h.dialog()).includes('Are you currently growing a crop?'));
 h.click('Not now');await h.flush();
 assert.equal(h.dialog(),undefined);
 assert.equal(h.writes.at(-1).data.cropSetupChoice,'skip');
});
test('denied location opens chooser; completed profile does not repeat onboarding after remount',()=>{
 const h=harness();h.click('Use my location');h.geo[0].fail();h.render();h.choose('te');h.click('Save language');
 assert.ok(JSON.stringify(h.dialog()).includes('farmer-name'));
 const reloaded=harness({id:'alice',profileCompletedAt:'saved',cropSetupCompletedAt:'saved',preferredLanguage:'te',locationConsent:'denied'});
 assert.equal(reloaded.dialog(),undefined);assert.equal(reloaded.render().props.value.language,'te');
 reloaded.render().props.value.requestLocation();
 reloaded.geo[0].fail();assert.equal(reloaded.render().props.value.language,'te');assert.equal(reloaded.dialog(),undefined);
});
test('regional suggestions use supported languages and the farmer can choose another language',async()=>{
 assert.equal(languages.stateLanguageMap['Andhra Pradesh'],'te');
 assert.equal(languages.stateLanguageMap['Tamil Nadu'],'ta');
 assert.equal(languages.stateLanguageMap.Karnataka,'kn');
 assert.equal(languages.stateLanguageMap.Kerala,'ml');
 assert.equal(languages.stateLanguageMap.Maharashtra,'mr');
 const h=harness();h.click('Use my location');
 await h.geo[0].ok({coords:{latitude:17,longitude:78}});await h.flush();
 assert.ok(JSON.stringify(h.dialog()).includes('తెలుగు'));
 assert.equal(h.storage.get('preferredLanguageCode:alice'),undefined);
 h.click('Choose another language');h.choose('ta');h.click('Save language');
 assert.equal(h.storage.get('preferredLanguageCode:alice'),'ta');
 assert.ok(JSON.stringify(h.dialog()).includes('farmer-name'));
});
test('crop onboarding supports current crop, decision help, skip, and existing-crop resume',async()=>{
 const choose=harness({id:'alice',profileCompletedAt:'saved',preferredLanguage:'en'});
 assert.ok(JSON.stringify(choose.dialog()).includes('Are you currently growing a crop?'));
 choose.click('Help me choose a crop');await choose.flush();
 assert.deepEqual(choose.navigation,['/business?setup=choose']);
 assert.equal(choose.writes.at(-1).data.cropSetupChoice,'choose');

 const current=harness({id:'alice',profileCompletedAt:'saved',preferredLanguage:'en'});
 current.click('Yes, I am growing a crop');await current.flush();
 assert.deepEqual(current.navigation,['/business?setup=current']);
 assert.equal(current.writes.at(-1).data.cropSetupChoice,'current');

 const existing=harness({id:'alice',profileCompletedAt:'saved',preferredLanguage:'en',activeCropSessionId:'owned-session'});
 assert.equal(existing.dialog(),undefined);
});
test('late location response cannot write or update a different anonymous farmer',async()=>{
 const h=harness();h.click('Use my location');h.state.user={uid:'bob'};h.render();
 await h.geo[0].ok({coords:{latitude:17,longitude:78}});await h.flush();
 assert.equal(h.writes.length,0);assert.equal(h.render().props.value.location,null);h.unmount();
});
test('onboarding has no visible login and requests microphone only from the explicit setup action',async()=>{
 const source=fs.readFileSync('src/components/features/permissions-manager.tsx','utf8');
 assert.doesNotMatch(source,/type=["'](?:email|password)["']/i);
 const h=harness();h.render();
 assert.equal(h.geo.length,0);assert.equal(h.media.length,0);
 h.click('Choose Language');
 assert.equal(h.geo.length,0);
 assert.ok(JSON.stringify(h.dialog()).includes('Save language'));
 h.click('Save language');h.click('Continue');await h.flush();
 assert.equal(h.media.length,0);
 h.click('Set up location and microphone');await h.flush();
 assert.equal(h.media.length,1);
});
test('confirmed language and completion state are isolated when the anonymous UID changes',()=>{
 const h=harness({id:'alice',profileCompletedAt:'saved',cropSetupCompletedAt:'saved',preferredLanguage:'te'});
 assert.equal(h.render().props.value.language,'te');
 h.state.user={uid:'bob'};
 h.state.profile={id:'bob',profileCompletedAt:'saved',cropSetupCompletedAt:'saved',preferredLanguage:'hi'};
 assert.equal(h.render().props.value.language,'hi');
 assert.equal(h.storage.get('preferredLanguageCode:bob'),undefined);
 assert.equal(h.dialog(),undefined);
});
