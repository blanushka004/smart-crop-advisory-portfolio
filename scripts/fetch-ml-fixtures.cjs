const { createHash } = require('node:crypto');
const { readFile, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const sources = require('../ml/fixtures/sources.json');

function gitBlobHash(bytes) {
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}

async function main() {
  for (const fixture of sources) {
    const path = join(__dirname, '..', fixture.file);
    const prior = await readFile(path).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (prior && gitBlobHash(prior) === fixture.gitBlobSha) continue;
    const response = await fetch(fixture.source, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error('Fixture download failed.');
    const image = Buffer.from(await response.arrayBuffer());
    if (gitBlobHash(image) !== fixture.gitBlobSha) throw new Error('Fixture checksum mismatch.');
    await writeFile(path, image);
  }
  console.log('Verified the three attributed smoke-test fixtures.');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
