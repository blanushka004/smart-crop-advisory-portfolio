import test from 'node:test';
import assert from 'node:assert/strict';
import { AiServiceError, classifyAiError, runWithAiFallback } from '../src/ai/model-adapter.ts';

test('AI error categories distinguish quota, unavailable and parser failures', () => {
  assert.equal(classifyAiError(new Error('429 RESOURCE_EXHAUSTED')), 'quota');
  assert.equal(classifyAiError(new Error('404 model NOT_FOUND')), 'unavailable');
  assert.equal(classifyAiError(new Error('output schema validation failed')), 'schema');
});

test('quota-limited primary uses only an explicitly supplied fallback', async () => {
  const calls = [];
  const result = await runWithAiFallback('test.fallback', async model => {
    calls.push(model);
    if (model.endsWith('/primary')) throw new Error('429 RESOURCE_EXHAUSTED');
    return 'ok';
  }, { primary: 'primary', fallback: 'fallback', timeoutMs: 100 });
  assert.equal(result, 'ok');
  assert.deepEqual(calls, ['googleai/primary', 'googleai/fallback']);
});

test('non-retryable schema failure does not switch models', async () => {
  const calls = [];
  await assert.rejects(
    runWithAiFallback('test.schema', async model => { calls.push(model); throw new Error('schema validation failed'); }, { primary: 'primary', fallback: 'fallback', timeoutMs: 100 }),
    error => error instanceof AiServiceError && error.category === 'schema',
  );
  assert.deepEqual(calls, ['googleai/primary']);
});

test('both-model failure returns a sanitized category', async () => {
  await assert.rejects(
    runWithAiFallback('test.both', async () => { throw new Error('503 UNAVAILABLE provider internal detail'); }, { primary: 'primary', fallback: 'fallback', timeoutMs: 100 }),
    error => error instanceof AiServiceError && error.message === 'AI request failed (unavailable)' && !error.message.includes('internal detail'),
  );
});

test('temporary rate limits honor Retry-After with one retry; exhausted quota is not retried', async () => {
  let attempts = 0; const delays = [];
  const result = await runWithAiFallback('test.rate', async () => {
    if (++attempts === 1) throw Object.assign(new Error('429 rate limit'), { headers: { 'retry-after': '2' } });
    return 'real-result';
  }, { primary: 'primary', wait: async ms => { delays.push(ms); } });
  assert.equal(result, 'real-result'); assert.equal(attempts, 2); assert.deepEqual(delays, [2000]);
  attempts = 0;
  await assert.rejects(runWithAiFallback('test.quota', async () => { attempts++; throw new Error('429 quota exhausted'); }, { primary: 'primary', wait: async () => { throw new Error('must not retry'); } }));
  assert.equal(attempts, 1);
});
