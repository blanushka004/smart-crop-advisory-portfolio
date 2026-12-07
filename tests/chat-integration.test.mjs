import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import * as farmer from '../src/lib/farmer.ts';
import * as languages from '../src/lib/languages.ts';
import * as localizedLabel from '../src/lib/localized-label.ts';
import { sessionProfile } from '../src/lib/session.ts';
import { cropActions } from '../src/lib/weather.ts';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('tsx/cjs');
const chatLanguage = require('../src/lib/chat-language.ts');

// Execute the real component handlers/effect cleanup with deferred server actions.
// This is a lifecycle/transport test, not browser rendering or speech verification.
function chatHarness(initialHistories = {}) {
  const slots = [], pendingEffects = [], requests = [], writes = [], clears = [], speechRequests = [], audio = [], recognition = [];
  const histories = new Map(Object.entries(initialHistories));
  class FakeAudio {
    constructor() { this.plays = 0; this.pauses = 0; audio.push(this); }
    async play() { this.plays++; }
    pause() { this.pauses++; }
  }
  class FakeRecognition {
    constructor() { recognition.push(this); }
    start() {}
    stop() {}
    abort() { this.aborted = true; }
  }
  let cursor = 0, dirty = false, tree;
  const state = { transitionPending: false, language: 'en', session: { id: 's1', farmerId: 'alice', crop: 'Wheat', farmArea: 1, farmAreaUnit: 'acre' }, user: { uid: 'alice' }, profile: { id: 'alice', farmArea: 99, currentCrop: 'Legacy crop', preferredLanguage: 'en' } };
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { const next = typeof value === 'function' ? value(slots[i]) : value; if (!Object.is(next, slots[i])) { slots[i] = next; dirty = true; } }];
    },
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useMemo(fn, deps) { const i = cursor++; if (!slots[i] || deps.some((d, n) => !Object.is(d, slots[i].deps[n]))) slots[i] = { deps, value: fn() }; return slots[i].value; },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
    useEffect(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((d, n) => !Object.is(d, slots[i].deps[n]))) {
        const previous = slots[i]; slots[i] = { deps };
        pendingEffects.push(() => { previous?.cleanup?.(); slots[i].cleanup = fn(); });
      }
    },
    useTransition() { return [state.transitionPending, fn => { void fn(); }]; },
  };
  const empty = [], db = {}, t = key => key, toast = () => {};
  const jsx = (type, props) => ({ type, props });
  const mock = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/hooks/use-farmer': { useFarmer: () => react.useMemo(() => ({ farmer: sessionProfile(state.profile, state.session), profile: state.profile, session: state.session }), [state.profile, state.session]) },
    '@/components/features/permissions-manager': { useLocationContext: () => ({ language: state.language, t, languageConfig: languages.getLanguage(state.language), location: null }) },
    '@/firebase': {
      useUser: () => ({ user: state.user }), useFirestore: () => db, useMemoFirebase: react.useMemo,
      useCollection: reference => ({ data: histories.get(String(reference).split('/')[1]) ?? empty }),
    },
    'firebase/firestore': { doc: (...args) => args.slice(1).join('/'), collection: (...args) => args.slice(1).join('/'), setDoc: async () => {} },
    '@/firebase/chat-history': {
      searchFarmerQuestions: () => [],
      selectOwnedChatHistory: (uid, sessionId, documents, maximum = 20) => documents
        .filter(item => (item.farmerId == null || item.farmerId === uid) && (item.sessionId ?? null) === sessionId)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).slice(-maximum),
      saveChatMessage: async (_db, uid, value) => {
        const stored = { ...value, farmerId: uid };
        writes.push({ path: `farmers/${uid}/chat_messages`, value: stored });
        const owned = histories.get(uid) ?? [];
        owned.push(stored); histories.set(uid, owned);
      },
      clearChatHistory: async (_db, uid, sessionId) => {
        const owned = histories.get(uid) ?? [];
        const kept = owned.filter(item => (item.sessionId ?? null) !== sessionId);
        histories.set(uid, kept); clears.push({ uid, sessionId, count: owned.length - kept.length });
        return owned.length - kept.length;
      },
      saveChatTranslation: async () => {},
    },
    '@/app/actions': { getAdvisory: input => new Promise(resolve => requests.push({ input, resolve })), getSpeech: input => new Promise(resolve => speechRequests.push({ input, resolve })), translateChatMessagesAction: async () => ({ translations: [] }) },
    '@/lib/advice-audio': { stopAdviceAudio: () => {} },
    '@/lib/localized-label': localizedLabel,
    '@/lib/farmer': farmer, '@/lib/languages': languages, '@/lib/chat-language': chatLanguage, '@/lib/browser-translations': { useBrowserTranslation: () => key => key }, '@/lib/utils': { cn: (...args) => args.filter(Boolean).join(' ') },
    '@/hooks/use-toast': { useToast: () => ({ toast }) },
  };
  const js = ts.transpileModule(fs.readFileSync(new URL('../src/components/features/chat-interface.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  new Function('require', 'exports', 'window', 'Audio', js)(name => mock[name] ?? new Proxy({}, { get: (_, key) => key }), exports, { SpeechRecognition: FakeRecognition }, FakeAudio);
  function render() {
    for (let count = 0; count < 30; count++) {
      dirty = false; cursor = 0; tree = exports.ChatInterface();
      pendingEffects.splice(0).forEach(effect => effect());
      if (!dirty) return tree;
    }
    throw new Error('Unstable test render');
  }
  function find(node, type, testId) {
    if (!node || typeof node !== 'object') return;
    if (node?.type === type && (!testId || node.props['data-testid'] === testId)) return node;
    for (const child of [node?.props?.children].flat(Infinity)) { const found = find(child, type, testId); if (found) return found; }
  }
  function button(node, label) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'Button' && [node.props.children].flat(Infinity).includes(label)) return node;
    for (const child of [node.props?.children].flat(Infinity)) { const found = button(child, label); if (found) return found; }
  }
  return {
    state, requests, writes, clears, histories, render, speechRequests, audio, recognition,
    input() { return find(render(), 'Textarea').props.value; },
    draft(text) { find(render(), 'Textarea').props.onChange({ target: { value: text } }); render(); },
    sendDisabled() { return find(render(), 'Button', 'chat-send').props.disabled; },
    changeChatLanguage(value) { find(render(), 'Select').props.onValueChange(value); render(); },
    click(label) { button(render(), label).props.onClick(); render(); },
    send(text) { find(render(), 'Textarea').props.onChange({ target: { value: text } }); find(render(), 'Textarea').props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} }); render(); },
    unmount() { slots.forEach(slot => slot?.cleanup?.()); },
    async resolve(index) { requests[index].resolve({ answerEnglish: `reply ${index}`, answerLocal: `local ${index}`, needsClarification: false }); await new Promise(resolve => setImmediate(resolve)); render(); },
    async resolveSpeech(index) { speechRequests[index].resolve({ audio: 'data:audio/wav;base64,test-transport-only' }); await new Promise(resolve => setImmediate(resolve)); render(); },
    async flush() { await new Promise(resolve => setImmediate(resolve)); return render(); },
  };
}

test('late chat reply cannot release the busy lock for a newer language request', async () => {
  const h = chatHarness(); h.send('first');
  h.changeChatLanguage('te'); h.send('second');
  await h.resolve(0);
  h.send('duplicate while second is pending');
  assert.equal(h.requests.length, 2);
  await h.resolve(1);
  assert.deepEqual(h.writes.filter(w => w.value.role === 'assistant').map(w => w.value.content), ['reply 1']);
});

test('an obsolete React transition cannot disable Send for a new language draft', async () => {
  const h = chatHarness(); h.state.transitionPending = true;
  h.draft('new question'); assert.equal(h.sendDisabled(), false);
  h.send('first'); h.draft('duplicate'); assert.equal(h.sendDisabled(), true);
  h.changeChatLanguage('te'); h.draft('new language question'); assert.equal(h.sendDisabled(), false);
  h.send('second'); await h.resolve(0);
  h.draft('must wait for the current request'); assert.equal(h.sendDisabled(), true);
  await h.resolve(1); h.draft('next question'); assert.equal(h.sendDisabled(), false);
});

test('returning to the same session never accepts a reply from its previous visit', async () => {
  const h = chatHarness(); h.send('old session question');
  h.state.session = { id: 's2', crop: 'Cotton' }; h.render();
  h.state.session = { id: 's1', crop: 'Wheat' }; h.render(); h.send('new visit question');
  await h.resolve(0);
  assert.equal(h.writes.filter(w => w.value.role === 'assistant').length, 0);
  await h.resolve(1);
  assert.equal(h.writes.filter(w => w.value.role === 'assistant').length, 1);
});

test('navigating away invalidates the pending reply before it can persist', async () => {
  const h = chatHarness(); h.send('pending'); h.unmount();
  await h.resolve(0);
  assert.equal(h.writes.filter(w => w.value.role === 'assistant').length, 0);
});

test('recognized speech is editable without sending and recognition stops on session change', () => {
  const h = chatHarness(); h.render();
  const microphone = h.recognition.at(-1);
  assert.equal(microphone.lang, languages.getLanguage('en').speechCode);
  microphone.onresult({ results: [[{ transcript: 'Review this transcript' }]] });
  assert.equal(h.input(), 'Review this transcript');
  assert.equal(h.requests.length, 0);
  h.state.session = { id: 's2', crop: 'Cotton' }; h.render();
  assert.equal(microphone.aborted, true);
  assert.equal(microphone.onresult, null);
});

test('chat renders text and selected-language shared voice without requesting audio', async () => {
  const h = chatHarness(); h.send('speak'); await h.resolve(0);
  const tree = h.render();
  assert.ok(JSON.stringify(tree).includes('reply 0'));
  assert.ok(JSON.stringify(tree).includes('AdviceVoice'));
  assert.equal(h.speechRequests.length, 0);
  h.state.language = 'te'; h.render();
  assert.ok(JSON.stringify(h.render()).includes('reply 0'));
  h.changeChatLanguage('te');
  assert.ok(JSON.stringify(h.render()).includes('reply 0'));
  assert.ok(JSON.stringify(h.render()).includes('Translating'));
});

test('session changes reach chat inputs and the shared weather/financial calculations', async () => {
  const h = chatHarness(); h.send('first crop context');
  const first = JSON.parse(h.requests[0].input.get('userProfile'));
  await h.resolve(0);
  h.state.session = { id: 's2', farmerId: 'alice', crop: 'Cotton', farmArea: 2, farmAreaUnit: 'hectare' };
  h.state.language = 'te'; h.render(); h.send('second crop context');
  const second = JSON.parse(h.requests[1].input.get('userProfile'));
  assert.equal(first.currentCrop, 'Wheat'); assert.equal(first.farmArea, 1);
  assert.equal(second.currentCrop, 'Cotton'); assert.equal(second.farmArea, 2);
  assert.equal(second.farmAreaUnit, 'hectare');
  assert.equal(h.requests[1].input.get('language'), 'te');
  const estimate = context => farmer.calculateFinancialEstimate(context.currentCrop, farmer.areaToAcres(context.farmArea, context.farmAreaUnit));
  assert.notEqual(estimate(first).totalCostMin, estimate(second).totalCostMin);
  const forecast = [{ date: '2026-09-11', humidity: 90, rainProb: 70, rainfall: 12, temperatureMax: 30, wind: 10 }];
  assert.ok(cropActions(forecast, first)[0].actions.some(a => a.includes('Wheat')));
  assert.ok(cropActions(forecast, second)[0].actions.some(a => a.includes('Cotton')));
  assert.equal(h.writes.at(-1).value.sessionId, 's2');
});

test('a second UID cannot render the first UID history', () => {
  const h = chatHarness({ alice: [{ farmerId: 'alice', role: 'user', content: 'Alice private history', clientId: 1, createdAt: '2026-01-01T00:00:00.000Z', language: 'en', sessionId: 's1' }] });
  assert.match(JSON.stringify(h.render()), /Alice private history/);
  h.state.user = { uid: 'bob' }; h.state.profile = null; h.state.session = null;
  assert.doesNotMatch(JSON.stringify(h.render()), /Alice private history/);
});

test('switching UID while an AI response is pending cannot persist or render the old reply', async () => {
  const h = chatHarness(); h.send('Alice pending question');
  h.state.user = { uid: 'bob' }; h.state.profile = null; h.state.session = null; h.render();
  await h.resolve(0);
  assert.equal(h.writes.filter(item => item.value.role === 'assistant').length, 0);
  assert.doesNotMatch(JSON.stringify(h.render()), /reply 0|Alice pending question/);
});

test('new UID prompt has no previous farmer name, crop, or conversation', () => {
  const h = chatHarness({ alice: [{ farmerId: 'alice', role: 'assistant', content: 'Alice answer', clientId: 1, createdAt: '2026-01-01T00:00:00.000Z', language: 'en', sessionId: 's1' }] });
  h.render();
  h.state.user = { uid: 'bob' }; h.state.profile = null; h.state.session = null; h.render(); h.send('General question');
  const profile = JSON.parse(h.requests[0].input.get('userProfile'));
  const history = JSON.parse(h.requests[0].input.get('history'));
  assert.equal(profile.name, undefined);
  assert.equal(profile.currentCrop, undefined);
  assert.deepEqual(history, []);
  assert.doesNotMatch(h.requests[0].input.get('userProfile'), /Alice|Wheat/);
});

test('the unified assistant accepts crop-choice questions without an active crop', () => {
  const h = chatHarness();
  h.state.session = null;
  h.state.profile = { id: 'alice', preferredLanguage: 'en', farmArea: 2, farmAreaUnit: 'acre', irrigationAvailability: 'limited' };
  h.render(); h.send('What crop can I grow with limited water?');
  assert.equal(h.requests.length, 1);
  const context = JSON.parse(h.requests[0].input.get('userProfile'));
  assert.equal(context.currentCrop, undefined);
  assert.equal(context.farmArea, 2);
  assert.equal(context.irrigationAvailability, 'limited');
  assert.equal(h.requests[0].input.get('query'), 'What crop can I grow with limited water?');
});

test('clearing chat deletes only the current UID conversation', async () => {
  const h = chatHarness({
    alice: [{ farmerId: 'alice', role: 'user', content: 'A message', clientId: 1, createdAt: '2026-01-01T00:00:00.000Z', language: 'en', sessionId: 's1' }],
    bob: [{ farmerId: 'bob', role: 'user', content: 'B message', clientId: 2, createdAt: '2026-01-01T00:00:01.000Z', language: 'en', sessionId: 's1' }],
  });
  h.render(); h.click('Clear conversation'); h.send('must not race the clear');
  assert.equal(h.requests.length, 0);
  await h.flush();
  assert.deepEqual(h.clears, [{ uid: 'alice', sessionId: 's1', count: 1 }]);
  assert.equal(h.histories.get('alice').length, 0);
  assert.equal(h.histories.get('bob').length, 1);
});
