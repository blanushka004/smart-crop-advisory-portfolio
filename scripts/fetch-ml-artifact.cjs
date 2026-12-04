const { createHash } = require('node:crypto');
const { createReadStream, createWriteStream } = require('node:fs');
const { mkdtemp, rename, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const provenance = require('../ml/artifacts/provenance.json');

const directory = join(__dirname, '..', 'ml', 'artifacts');
const destination = join(directory, 'efficientnet-b4-plantvillage.pth');

async function main() {
  const existing = createHash('sha256');
  try {
    for await (const chunk of createReadStream(destination)) existing.update(chunk);
    if (existing.digest('hex') === provenance.sha256) {
      console.log('Existing model matches the pinned checksum.');
      return;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const temporary = await mkdtemp(join(directory, '.download-'));
  try {
    const response = await fetch(provenance.source, { signal: AbortSignal.timeout(180_000) });
    if (!response.ok || !response.body) throw new Error('Model download failed.');
    const hash = createHash('sha256');
    let bytes = 0;
    const validate = new Transform({
      transform(chunk, _encoding, callback) {
        bytes += chunk.length;
        if (bytes > provenance.bytes) return callback(new Error('Model exceeded the pinned size.'));
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    const pending = join(temporary, 'model.pth');
    await pipeline(Readable.fromWeb(response.body), validate, createWriteStream(pending, { flags: 'wx' }));
    if (bytes !== provenance.bytes || hash.digest('hex') !== provenance.sha256) {
      throw new Error('Model did not match the pinned size and checksum.');
    }
    await rename(pending, destination);
    console.log('Downloaded and verified the pinned model.');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
