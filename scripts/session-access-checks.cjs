// Additional real REST checks, scoped exclusively to the probe's fresh owner.
// request rejects provider errors; no raw responses or identifiers are reported.
async function checkSessionAccess({ request, base, owner, other, fields, remember, created, secondSessionId, foreignSessionId }) {
  const report = {};
  const profile = `farmers/${owner.localId}`;
  const id = fields.id.stringValue;
  const path = `${profile}/crop_sessions/${id}`;
  const headers = account => ({ Authorization: `Bearer ${account.idToken}`, 'Content-Type': 'application/json' });
  const read = target => request(`${base}/${target}`, { headers: headers(owner) });
  const patch = (target, values, account = owner, exists = true) => request(`${base}/${target}?currentDocument.exists=${exists}&${Object.keys(values).map(key => `updateMask.fieldPaths=${key}`).join('&')}`, { method: 'PATCH', headers: headers(account), body: JSON.stringify({ fields: values }) });
  const remove = (target, account = owner) => request(`${base}/${target}`, { method: 'DELETE', headers: headers(account) });
  const query = account => request(`${base}/${profile}:runQuery`, { method: 'POST', headers: headers(account), body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'crop_sessions' }] } }) });
  async function check(name, run) {
    try { report[name] = { status: await run() ? 'verified' : 'failed' }; }
    catch (e) { report[name] = { status: 'failed', code: /^[A-Z0-9_]{1,80}$/.test(e.code || '') ? e.code : 'REQUEST_FAILED' }; }
    return report[name].status === 'verified';
  }
  // Business uses an unfiltered collection subscription within this owner path.
  await check('ownerSessionQuery', async () => {
    const rows = await query(owner);
    return Array.isArray(rows) && (!created || rows.some(row => row.document?.fields?.id?.stringValue === id));
  });
  const dependent = ['ownerSessionUpdate', 'secondSessionCreate', 'sessionSelectionReadback', 'crossUserSessionRead', 'crossUserSessionQuery', 'crossUserSessionUpdate', 'crossUserSessionCreate', 'crossUserSessionDelete', 'ownerSessionDelete'];
  if (!created) {
    for (const name of dependent) report[name] = { status: 'untested', reason: 'Owner session creation failed; blanket denial is not proof of ownership isolation.' };
    return report;
  }
  await check('ownerSessionUpdate', async () => {
    await patch(path, { variety: { stringValue: 'Probe update' } });
    const saved = await read(path);
    return saved.fields?.variety?.stringValue === 'Probe update' && saved.fields?.farmerId?.stringValue === owner.localId && saved.fields?.crop?.stringValue === fields.crop.stringValue;
  });
  const secondId = secondSessionId || `${id}-second`, secondPath = `${profile}/crop_sessions/${secondId}`;
  const second = { ...fields, id: { stringValue: secondId }, crop: { stringValue: 'Cotton' }, farmArea: { doubleValue: 2 }, farmAreaUnit: { stringValue: 'hectare' } };
  const secondCreated = await check('secondSessionCreate', async () => {
    await request(`${base}/${secondPath}?currentDocument.exists=false`, { method: 'PATCH', headers: headers(owner), body: JSON.stringify({ fields: second }) });
    remember(secondPath);
    return (await read(secondPath)).fields?.crop?.stringValue === 'Cotton';
  });
  if (secondCreated) {
    await check('sessionSelectionReadback', async () => {
      // Same merged pointer update as activateCropSession; reread both documents
      // remotely after each switch, without any in-memory profile fallback.
      for (const [selectedId, crop, area, unit] of [[secondId, 'Cotton', 2, 'hectare'], [id, fields.crop.stringValue, Number(fields.farmArea.doubleValue ?? fields.farmArea.integerValue), fields.farmAreaUnit.stringValue]]) {
        await patch(profile, { activeCropSessionId: { stringValue: selectedId }, updatedAt: { stringValue: new Date().toISOString() } });
        const savedProfile = await read(profile);
        if (savedProfile.fields?.activeCropSessionId?.stringValue !== selectedId) return false;
        const selected = await read(`${profile}/crop_sessions/${selectedId}`);
        if (selected.fields?.farmerId?.stringValue !== owner.localId || selected.fields?.crop?.stringValue !== crop || Number(selected.fields?.farmArea?.doubleValue ?? selected.fields?.farmArea?.integerValue) !== area || selected.fields?.farmAreaUnit?.stringValue !== unit) return false;
      }
      return true;
    });
  } else report.sessionSelectionReadback = { status: 'untested', reason: 'Second session could not be created.' };
  async function denied(run) {
    try { await run(); return false; } catch (e) { if (e.code === 'PERMISSION_DENIED') return true; throw e; }
  }
  await check('crossUserSessionRead', () => denied(() => request(`${base}/${path}`, { headers: headers(other) })));
  await check('crossUserSessionQuery', () => denied(() => query(other)));
  await check('crossUserSessionUpdate', () => denied(() => patch(path, { variety: { stringValue: 'Unexpected cross-user write' } }, other)));
  const forbiddenId = foreignSessionId || `${id}-forbidden`, forbiddenPath = `${profile}/crop_sessions/${forbiddenId}`;
  await check('crossUserSessionCreate', () => denied(async () => {
    await request(`${base}/${forbiddenPath}?currentDocument.exists=false`, { method: 'PATCH', headers: headers(other), body: JSON.stringify({ fields: { ...fields, id: { stringValue: forbiddenId } } }) });
    remember(forbiddenPath); // Clean up even if a security regression permits it.
  }));
  await check('crossUserSessionDelete', () => denied(() => remove(path, other)));
  await check('ownerSessionDelete', async () => {
    await remove(path);
    try { await read(path); return false; }
    catch (error) { return error.code === 'NOT_FOUND'; }
  });
  return report;
}
module.exports = { checkSessionAccess };
