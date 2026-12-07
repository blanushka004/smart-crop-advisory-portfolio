import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function loadHistory() {
  const records = new Map();
  let nextId = 0;
  const pathOf = (...parts) => parts.flatMap(part => typeof part === 'string' ? [part] : part?.path ? [part.path] : []).join('/');
  const sdk = {
    collection: (...parts) => ({ path: pathOf(...parts) }),
    doc: (reference, id) => ({ path: `${reference.path}/${id}`, id }),
    addDoc: async (reference, value) => {
      const id = `message-${++nextId}`;
      records.set(`${reference.path}/${id}`, structuredClone(value));
      return { id, path: `${reference.path}/${id}` };
    },
    getDocs: async reference => ({
      docs: [...records]
        .filter(([path]) => path.startsWith(`${reference.path}/`) && !path.slice(reference.path.length + 1).includes('/'))
        .map(([path, value]) => ({ id: path.split('/').at(-1), data: () => structuredClone(value) })),
    }),
    writeBatch: () => {
      const deletes = [];
      return { delete: reference => deletes.push(reference.path), commit: async () => deletes.forEach(path => records.delete(path)) };
    },
  };
  const source = fs.readFileSync(new URL('../src/firebase/chat-history.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  new Function('require', 'exports', js)(name => name === 'firebase/firestore' ? sdk : undefined, exports);
  return { ...exports, records, db: {} };
}

const message = (content, clientId, sessionId = null) => ({
  role: 'user', content, clientId, sessionId, language: 'en', createdAt: new Date(clientId).toISOString(),
});

test('same UID reload selects its stored history and a second UID starts empty', async () => {
  const history = loadHistory();
  await history.saveChatMessage(history.db, 'uid-a', message('A private question', 1));
  const path = history.chatHistoryPath('uid-a');
  const saved = [...history.records].filter(([key]) => key.startsWith(`${path}/`)).map(([key, value]) => ({ id: key.split('/').at(-1), ...value }));

  assert.deepEqual(history.selectOwnedChatHistory('uid-a', null, saved).map(item => item.content), ['A private question']);
  assert.deepEqual(history.selectOwnedChatHistory('uid-b', null, []), []);
  assert.equal(saved[0].farmerId, 'uid-a');
  assert.equal(path, 'farmers/uid-a/chat_messages');
});

test('stored owner field and session filter reject foreign or unrelated messages', () => {
  const history = loadHistory();
  const documents = [
    { ...message('owned general', 1), farmerId: 'uid-a' },
    { ...message('foreign payload', 2), farmerId: 'uid-b' },
    { ...message('owned crop session', 3, 'crop-1'), farmerId: 'uid-a' },
  ];
  assert.deepEqual(history.selectOwnedChatHistory('uid-a', null, documents).map(item => item.content), ['owned general']);
  assert.deepEqual(history.selectOwnedChatHistory('uid-a', 'crop-1', documents).map(item => item.content), ['owned crop session']);
});

test('clearing a conversation deletes only that UID and session', async () => {
  const history = loadHistory();
  await history.saveChatMessage(history.db, 'uid-a', message('A general', 1));
  await history.saveChatMessage(history.db, 'uid-a', message('A crop', 2, 'crop-1'));
  await history.saveChatMessage(history.db, 'uid-b', message('B general', 3));

  assert.equal(await history.clearChatHistory(history.db, 'uid-a', null), 1);
  const remaining = [...history.records.values()].map(value => value.content).sort();
  assert.deepEqual(remaining, ['A crop', 'B general']);
});

test('local Firestore chat rules require path ownership and matching owner fields', () => {
  const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const block = rules.match(/match \/chat_messages\/\{messageId\} \{([\s\S]*?)\n\s*\}/)?.[1] ?? '';
  assert.match(block, /allow read, delete: if isOwner\(farmerId\)/);
  assert.match(block, /allow create, update: if isOwner\(farmerId\)/);
  assert.match(block, /request\.resource\.data\.farmerId == farmerId/);
  assert.doesNotMatch(block, /if true/);
});

test('past questions search stays with one farmer across seasons', () => {
  const { searchFarmerQuestions } = loadHistory();
  const documents = [
    { ...message('Strawberry costs', 1, 'spring'), farmerId: 'uid-a' },
    { ...message('Strawberry irrigation', 2, 'summer'), farmerId: 'uid-a' },
    { ...message('Strawberry yield', 3, 'spring'), farmerId: 'uid-b' },
    { ...message('Strawberry answer', 4, 'spring'), role: 'assistant', farmerId: 'uid-a' },
  ];
  assert.deepEqual(
    searchFarmerQuestions('uid-a', documents, ' STRAWBERRY ').map(item => item.content),
    ['Strawberry irrigation', 'Strawberry costs'],
  );
});
