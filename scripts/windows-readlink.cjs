/*
 * Some Windows workspace filesystems report EISDIR when readlink is called on
 * an ordinary file or directory. Node tools expect EINVAL for a non-link. Normalize only
 * that verified case; never turn a failed read into a successful result.
 */
const fs = require('node:fs');

function normalizeReadlinkError(error, path, lstat = fs.lstatSync) {
  if (error?.code !== 'EISDIR') return error;
  try {
    const stat = lstat(path);
    if ((stat.isFile() || stat.isDirectory()) && !stat.isSymbolicLink()) {
      error.code = 'EINVAL';
      error.errno = -4071;
    }
  } catch { /* Preserve the original failure if the path cannot be verified. */ }
  return error;
}

if (process.platform === 'win32') {
  const readlink = fs.readlink;
  const readlinkSync = fs.readlinkSync;
  const promiseReadlink = fs.promises.readlink;
  fs.readlink = function (path, options, callback) {
    if (typeof options === 'function') { callback = options; options = undefined; }
    return readlink.call(fs, path, options, (error, result) => callback(error ? normalizeReadlinkError(error, path) : null, result));
  };
  fs.readlinkSync = function (path, options) {
    try { return readlinkSync.call(fs, path, options); }
    catch (error) { throw normalizeReadlinkError(error, path); }
  };
  fs.promises.readlink = async function (path, options) {
    try { return await promiseReadlink.call(fs.promises, path, options); }
    catch (error) { throw normalizeReadlinkError(error, path); }
  };
  require('node:module').syncBuiltinESMExports();
}

module.exports = { normalizeReadlinkError };
