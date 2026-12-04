import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { normalizeReadlinkError } = require('../scripts/windows-readlink.cjs');

test('Windows compatibility only normalizes a verified ordinary file failure', () => {
  const error = { code: 'EISDIR' };
  assert.equal(normalizeReadlinkError(error, 'file', () => ({ isFile: () => true, isSymbolicLink: () => false })).code, 'EINVAL');
  for (const stat of [
    { isFile: () => false, isDirectory: () => false, isSymbolicLink: () => false },
    { isFile: () => true, isSymbolicLink: () => true },
  ]) assert.equal(normalizeReadlinkError({ code: 'EISDIR' }, 'path', () => stat).code, 'EISDIR');
  assert.equal(normalizeReadlinkError({ code: 'EISDIR' }, 'directory', () => ({ isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false })).code, 'EINVAL');
  assert.equal(normalizeReadlinkError({ code: 'ENOENT' }, 'missing').code, 'ENOENT');
  assert.equal(normalizeReadlinkError({ code: 'EISDIR' }, 'inaccessible', () => { throw Error(); }).code, 'EISDIR');
});
