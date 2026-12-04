import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('classifier evaluation self-check distinguishes runtime readiness from missing held-out metrics', () => {
  const run = spawnSync(process.env.SMART_CROP_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['ml/evaluate.py', '--self-check'], { encoding: 'utf8', timeout: 60000 });
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.status, 'ready');
  assert.equal(report.classCount, 38);
  assert.equal(report.metricsProduced, false);
});
