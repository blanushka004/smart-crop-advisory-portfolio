import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import * as farmer from '../src/lib/farmer.ts';
import * as session from '../src/lib/session.ts';
import * as crops from '../src/lib/crops.ts';

// Exercise the real write functions with an isolated Firestore transport.
// No network calls and no writes to the farmer's Firebase project.
function loadWrites({ rejectCommit = false, document = null } = {}) {
  const calls = [];
  const db = {};
  const sdk = {
    collection: (...args) => ({ path: [args[0]?.path, ...args.slice(1)].filter(Boolean).join('/') }),
    doc: (...args) => args.length === 1 ? { id: 'new-id', path: `${args[0].path}/new-id` } : { id: args.at(-1), path: args.slice(1).join('/') },
    getDoc: async () => ({ exists: () => !!document, data: () => document, id: document?.id }),
    writeBatch: () => ({ set: (ref, value, options) => calls.push({ path: ref.path, value, options }), commit: async () => { calls.push({ commit: true }); if (rejectCommit) throw new Error('permission-denied'); } }),
  };
  const source = fs.readFileSync(new URL('../src/firebase/farmer-writes.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  new Function('require', 'exports', js)(name => ({ 'firebase/firestore': sdk, '@/lib/farmer': farmer, '@/lib/session': session, '@/lib/crops': crops })[name], exports);
  return { calls, db, ...exports };
}

test('new session and active pointer are committed in one batch under the same owner', async () => {
  const f = loadWrites();
  const id = await f.saveCropSession(f.db, 'alice', { crop: 'Wheat', farmArea: 2, farmAreaUnit: 'hectare' });
  assert.equal(id, 'new-id');
  assert.equal(f.calls[0].path, 'farmers/alice/crop_sessions/new-id');
  assert.equal(f.calls[0].value.farmerId, 'alice');
  assert.equal(f.calls[0].value.status, 'PLANNED');
  assert.equal(f.calls[1].path, 'farmers/alice');
  assert.equal(f.calls[1].value.activeCropSessionId, id);
  assert.equal(f.calls[1].value.cropSetupChoice, 'current');
  assert.ok(f.calls[1].value.cropSetupCompletedAt);
  assert.deepEqual(f.calls[2], { commit: true });
});

test('failed cloud commit rejects and invalid inputs create no writes', async () => {
  const f = loadWrites({ rejectCommit: true });
  await assert.rejects(f.saveCropSession(f.db, 'alice', { crop: 'Wheat', farmArea: 2, farmAreaUnit: 'acre' }), /permission-denied/);
  const invalid = loadWrites();
  await assert.rejects(invalid.saveCropSession(invalid.db, 'alice', { crop: 'Wheat', farmArea: 0, farmAreaUnit: 'acre' }));
  assert.equal(invalid.calls.length, 0);
  await assert.rejects(invalid.saveCropSession(invalid.db, 'alice', { crop: 'Wheat', farmArea: 1, farmAreaUnit: 'acre', sowingDate: '2026-02-31' }));
  assert.equal(invalid.calls.length, 0);
});

test('activation refuses a document owned by another farmer', async () => {
  const f = loadWrites({ document: { id: 's1', farmerId: 'bob' } });
  await assert.rejects(f.activateCropSession(f.db, 'alice', 's1'), /does not belong/);
  assert.equal(f.calls.length, 0);
});

test('analysis record and profile summary retain identical session and owner attribution', async () => {
  const f = loadWrites();
  await f.saveAnalysis(f.db, 'alice', 's1', 'soil_analyses', { unit: 'ppm', nitrogen: 12 });
  assert.equal(f.calls[0].value.sessionId, 's1');
  assert.equal(f.calls[0].value.farmerId, 'alice');
  assert.deepEqual(f.calls[1].value.soilAnalysis, f.calls[0].value);
  assert.deepEqual(f.calls[2], { commit: true });
});
