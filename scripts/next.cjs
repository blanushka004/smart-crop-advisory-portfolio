// Inherit the compatibility fix in Next's build workers and child processes.
const path = require('node:path');
const shim = path.join(__dirname, 'windows-readlink.cjs').replaceAll('\\', '/');
if (process.platform === 'win32') {
  require(shim);
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS || ''} --require="${shim}"`.trim();
}
require('next/dist/bin/next');
