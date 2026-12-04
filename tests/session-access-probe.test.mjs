import test from 'node:test';
import assert from 'node:assert/strict';
import checks from '../scripts/session-access-checks.cjs';
import errors from '../scripts/integration-errors.cjs';

test('streamed Firestore errors preserve their classification without exposing provider messages', () => {
  const error = { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions. Sensitive provider detail omitted.' };
  for (const status of [200, 403]) assert.deepEqual(errors.responseError([{ error }], status), { code: 'PERMISSION_DENIED', reason: undefined, category: 'insufficient-permissions' });
  assert.equal(errors.responseError([{ document: { fields: {} } }], 200), null);
  assert.equal(errors.responseError({ error: { message: 'https://example.invalid/private-token' } }, 403).code, '403');
});

// Test the probe's assertions, not deployed Firebase permissions.
function fixture({ ownerDenied = false, otherAllowed = false } = {}) {
  const base = 'https://example.invalid/documents';
  const owner = { localId: 'test-owner', idToken: 'test-owner-token' };
  const other = { localId: 'test-other', idToken: 'test-other-token' };
  const fields = { id: { stringValue: 'probe' }, farmerId: { stringValue: owner.localId }, crop: { stringValue: 'Wheat' }, farmArea: { doubleValue: 1 }, farmAreaUnit: { stringValue: 'acre' } };
  const profile = `farmers/${owner.localId}`, path = `${profile}/crop_sessions/probe`;
  const docs = new Map([[profile, { preferredLanguage: { stringValue: 'te' }, activeCropSessionId: fields.id }]]);
  if (!ownerDenied) docs.set(path, structuredClone(fields));
  const remembered = [], calls = [];
  async function request(url, options = {}) {
    const parsed = new URL(url), target = parsed.pathname.replace('/documents/', '');
    const foreign = options.headers.Authorization === `Bearer ${other.idToken}`;
    calls.push({ target, foreign, method: options.method || 'GET' });
    if ((foreign && !otherAllowed) || (ownerDenied && (target.includes('crop_sessions') || target.endsWith(':runQuery')))) throw { code: 'PERMISSION_DENIED' };
    if (target.endsWith(':runQuery')) {
      assert.deepEqual(JSON.parse(options.body), { structuredQuery: { from: [{ collectionId: 'crop_sessions' }] } });
      return [...docs].filter(([key]) => key.startsWith(`${profile}/crop_sessions/`)).map(([, value]) => ({ document: { fields: structuredClone(value) } }));
    }
    if (options.method === 'DELETE') { docs.delete(target); return {}; }
    if (options.method === 'PATCH') {
      if (parsed.searchParams.get('currentDocument.exists') === 'true' && !docs.has(target)) throw { code: 'NOT_FOUND' };
      if (parsed.searchParams.get('currentDocument.exists') === 'false' && docs.has(target)) throw { code: 'ALREADY_EXISTS' };
      docs.set(target, { ...docs.get(target), ...JSON.parse(options.body).fields });
    }
    if (!docs.has(target)) throw { code: 'NOT_FOUND' };
    return { fields: structuredClone(docs.get(target)) };
  }
  return { docs, calls, remembered, profile, run: () => checks.checkSessionAccess({ request, base, owner, other, fields, remember: path => remembered.push(path), created: !ownerDenied }) };
}

test('session probe verifies updates, list, two persisted selections and cross-user denial', async () => {
  const f = fixture(); const result = await f.run();
  assert.ok(Object.values(result).every(check => check.status === 'verified'));
  assert.equal(f.docs.get(f.profile).activeCropSessionId.stringValue, 'probe');
  assert.equal(f.docs.get(f.profile).preferredLanguage.stringValue, 'te');
  assert.equal(f.docs.has(`${f.profile}/crop_sessions/probe`), false);
  assert.deepEqual(f.remembered, [`${f.profile}/crop_sessions/probe-second`]);
});

test('blanket denial cannot be reported as verified ownership isolation', async () => {
  const f = fixture({ ownerDenied: true }); const result = await f.run();
  assert.equal(result.ownerSessionQuery.status, 'failed');
  assert.equal(result.ownerSessionQuery.code, 'PERMISSION_DENIED');
  assert.equal(result.ownerSessionUpdate.status, 'untested');
  assert.equal(result.sessionSelectionReadback.status, 'untested');
  assert.equal(result.crossUserSessionRead.status, 'untested');
  assert.equal(f.calls.length, 1);
});

test('probe reports every unexpected cross-user access and tracks leaked test writes for cleanup', async () => {
  const f = fixture({ otherAllowed: true }); const result = await f.run();
  for (const name of ['crossUserSessionRead', 'crossUserSessionQuery', 'crossUserSessionCreate', 'crossUserSessionUpdate', 'crossUserSessionDelete']) assert.equal(result[name].status, 'failed');
  assert.ok(f.remembered.includes(`${f.profile}/crop_sessions/probe-forbidden`));
});
