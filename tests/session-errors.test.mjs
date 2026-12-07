import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import * as farmer from '../src/lib/farmer.ts';
import * as crops from '../src/lib/crops.ts';
import * as regions from '../src/lib/india-regions.ts';

function load(file, mocks) {
  const js = ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  new Function('require', 'exports', js)(name => mocks[name] ?? new Proxy({}, { get: (_, key) => key }), exports);
  return exports;
}
function harness() {
  const slots = [], effects = [], transitions = [], listeners = new Set(), events = [], toasts = [];
  let cursor = 0, dirty = false;
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], v => { const next = typeof v === 'function' ? v(slots[i]) : v; if (!Object.is(next, slots[i])) { dirty = true; slots[i] = next; } }]; },
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useMemo(fn, deps) { const i = cursor++; if (!slots[i] || deps.some((v, n) => !Object.is(v, slots[i].deps[n]))) slots[i] = { value: fn(), deps }; return slots[i].value; },
    useCallback(fn, deps) { const i = cursor++; if (!slots[i] || deps.some((v, n) => !Object.is(v, slots[i].deps[n]))) slots[i] = { value: fn, deps }; return slots[i].value; },
    useEffect(fn, deps) { const i = cursor++; if (!slots[i] || deps.some((v, n) => !Object.is(v, slots[i].deps[n]))) { const old = slots[i]; slots[i] = { deps }; effects.push(() => { old?.cleanup?.(); slots[i].cleanup = fn(); }); } },
    useTransition() { return [false, fn => transitions.push(fn())]; },
  };
  const emitter = { on: (_, fn) => listeners.add(fn), off: (_, fn) => listeners.delete(fn), emit: (_, e) => { events.push(e); listeners.forEach(fn => fn(e)); } };
  class PermissionError extends Error { constructor(context) { super('permission-denied'); this.request = context; } }
  const module = load('../src/firebase/session-errors.ts', { './error-emitter': { errorEmitter: emitter }, './errors': { FirestorePermissionError: PermissionError } });
  const jsx = (type, props) => ({ type, props });
  const mocks = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, '@/firebase/error-emitter': { errorEmitter: emitter }, '@/firebase/errors': { FirestorePermissionError: PermissionError }, '@/firebase/session-errors': module };
  function render(Component) { for (let n = 0; n < 25; n++) { cursor = 0; dirty = false; const tree = Component(); effects.splice(0).forEach(fn => fn()); if (!dirty) return tree; } throw new Error('Unstable test render'); }
  return { ...module, mocks, render, events, listeners, transitions, toasts, cleanup: () => slots.forEach(s => s?.cleanup?.()) };
}
function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (predicate(node)) return node;
  for (const child of [node.props?.children].flat(Infinity)) { const match = find(child, predicate); if (match) return match; }
}

test('expected session permission errors route to one alert; unrelated errors are not relabeled', () => {
  const h = harness();
  assert.equal(h.reportSessionPermissionError({ code: 'unavailable' }, 'alice'), false);
  assert.equal(h.events.length, 0);
  h.mocks['@/components/features/permissions-manager'] = { useLocationContext: () => ({ t: v => v }) };
  h.mocks['@/firebase'] = { useUser: () => ({ user: { uid: 'alice' } }) };
  const { FirebaseErrorListener } = load('../src/components/FirebaseErrorListener.tsx', h.mocks);
  assert.equal(h.render(FirebaseErrorListener), null);
  h.reportSessionPermissionError({ code: 'permission-denied' }, 'alice');
  h.reportSessionPermissionError({ code: 'permission-denied' }, 'alice');
  const alert = h.render(FirebaseErrorListener);
  assert.equal(alert.props.role, 'alert');
  assert.match(alert.props.children[0], /Your crop could not be loaded or saved right now/);
  assert.equal(h.listeners.size, 1);
  h.cleanup(); assert.equal(h.listeners.size, 0);
});

test('Business keeps its estimate and shows one useful save-denied message', async () => {
  const h = harness(); let rejectCommit; let saveCalls = 0;
  const pending = new Promise((_, reject) => { rejectCommit = reject; });
  const db = {}, user = { uid: 'alice' }, profile = { intendedCrop: 'Wheat', farmArea: 1, farmAreaUnit: 'acre' }, empty = [];
  Object.assign(h.mocks, {
    'next/dynamic': { __esModule: true, default: () => () => null },
    '@/lib/farmer': farmer,
    '@/lib/crops': crops,
    '@/lib/india-regions': regions,
    '@/lib/crop-references': { planningReferencesFor: () => [] },
    '@/hooks/use-farmer': { useFarmer: () => ({ profile, session: null, farmer: profile, isLoading: false }) },
    '@/lib/business-estimate-state': { businessDraftStatus: ({ crop, area, areaUnit }) => !crop.trim() ? 'empty-crop' : (() => { try { farmer.areaToAcres(Number(area), areaUnit); return farmer.isSupportedReferenceCrop(crop) ? 'ready' : 'unsupported-crop'; } catch { return 'invalid-area'; } })(), createBusinessEstimateSnapshot: ({ uid, crop, area, areaUnit, irrigationAvailability }) => ({ ownerUid: uid, crop, area, areaUnit, estimate: farmer.calculateFinancialEstimate(crop, farmer.areaToAcres(area, areaUnit), irrigationAvailability) }), saveBusinessEstimateSnapshot() {}, loadBusinessEstimateSnapshot: () => null },
    '@/lib/localized-label': { localizedLabel: (value, t) => t(value) },
    '@/lib/market-sources': { buyerChannelsFor: () => [], marketInformationSites: [], exportInformationSites: [] },
    '@/lib/formatting': { financialOutcome: (a, b) => ({ kind: 'profit', value: `${a}-${b}` }), formatInr: String, formatInrRange: (a, b) => `${a}-${b}`, formatInrRangePerUnit: (a, b, unit) => `${a}-${b} ${unit}` },
    '@/components/features/permissions-manager': { useLocationContext: () => ({ t: x => x, language: 'en', languageConfig: { locale: 'en-IN' } }) },
    '@/firebase': { useUser: () => ({ user }), useFirestore: () => db, useMemoFirebase: h.mocks.react.useMemo, useCollection: () => ({ data: empty }) },
    'firebase/firestore': { doc: (...args) => args.slice(1).join('/'), collection: (...args) => args.slice(1).join('/') },
    '@/firebase/farmer-writes': { saveCropSession: async (_, uid, input) => { saveCalls++; assert.equal(uid, 'alice'); assert.equal(input.crop, 'Wheat'); return pending; } },
    '@/hooks/use-toast': { useToast: () => ({ toast: t => h.toasts.push(t) }) },
  });
  const previousWindow = globalThis.window;
  globalThis.window = { location: { search: '' }, history: { replaceState() {} } };
  try {
    const Business = load('../src/app/business/page.tsx', h.mocks).default;
    const tree = h.render(Business);
    const button = find(tree, n => n.type === 'Button' && JSON.stringify(n.props.children).includes('Start Growing'));
    assert.ok(button); button.props.onClick();
    assert.equal(saveCalls, 1); assert.equal(h.toasts.length, 0);
    rejectCommit({ code: 'permission-denied' }); await Promise.all(h.transitions);
    assert.equal(h.events.length, 0); assert.equal(h.toasts.length, 1);
    assert.match(h.toasts[0].description, /estimate is shown/);
  } finally {
    globalThis.window = previousWindow;
  }
});

for (const [file, hook] of [['use-doc', 'useDoc'], ['use-collection', 'useCollection']]) {
  test(`${hook} returns permission errors without resubscribing on error renders`, () => {
    const h = harness(); let fail; let subscriptions = 0, cleanups = 0;
    h.mocks['firebase/firestore'] = { onSnapshot: (_, success, error) => { subscriptions++; fail = error; return () => cleanups++; } };
    const useSnapshot = load(`../src/firebase/firestore/${file}.tsx`, h.mocks)[hook];
    const ref = { path: 'farmers/alice/crop_sessions', type: 'collection', __memo: true };
    const View = () => useSnapshot(ref);
    h.render(View);
    fail({ code: 'permission-denied' });
    const state = h.render(View); h.render(View);
    assert.equal(state.error.code, 'permission-denied'); assert.equal(state.isLoading, false);
    assert.equal(state.data, null); assert.equal(subscriptions, 1); assert.equal(h.events.length, 1);
    h.cleanup(); assert.equal(cleanups, 1);
  });
}
