import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { acceptClassification, CLASSIFIER_THRESHOLD, type ClassScore } from '@/lib/classifier-policy';

export type ClassifierResult = { status: 'classified' | 'unknown'; isPlant: boolean; top: ClassScore[]; threshold: number; modelRevision?: string; method: 'EfficientNet-B4 / PlantVillage'; };
type WorkerReply = { top: ClassScore[]; modelRevision: string; classCount: number; scoreSum: number; unsupported?: boolean; _timings?: Record<string, number>; error?: string };
type Pending = { resolve: (value: WorkerReply) => void; reject: (reason: Error) => void; timer: ReturnType<typeof setTimeout> };
const classifierRuntime = globalThis as typeof globalThis & { __smartCropClassifier?: { child: ReturnType<typeof spawn>; pending: Map<string, Pending>; sequence: number } };

function persistentRuntime() {
  if (classifierRuntime.__smartCropClassifier) return classifierRuntime.__smartCropClassifier;
  const child = spawn(process.env.SMART_CROP_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [path.join(process.cwd(), 'ml', 'worker.py')], { windowsHide: true, stdio: ['pipe','pipe','pipe'] });
  const runtime = { child, pending: new Map<string, Pending>(), sequence: 0 };
  classifierRuntime.__smartCropClassifier = runtime;
  createInterface({ input: child.stdout }).on('line', line => {
    let parsed: any; try { parsed = JSON.parse(line); } catch { return; }
    const request = runtime.pending.get(String(parsed.id));
    if (!request) return;
    clearTimeout(request.timer); runtime.pending.delete(String(parsed.id));
    if (parsed.error) request.reject(new Error('Classifier failed')); else request.resolve(parsed);
  });
  const fail = () => {
    if (classifierRuntime.__smartCropClassifier === runtime) delete classifierRuntime.__smartCropClassifier;
    for (const request of runtime.pending.values()) { clearTimeout(request.timer); request.reject(new Error('Classifier runtime unavailable')); }
    runtime.pending.clear();
  };
  child.once('error', fail); child.once('exit', fail); child.stderr.on('data', () => {});
  return runtime;
}

async function runPersistent(imageBase64: string) {
  const runtime = persistentRuntime();
  const id = String(++runtime.sequence);
  return new Promise<WorkerReply>((resolve, reject) => {
    const timer = setTimeout(() => { runtime.pending.delete(id); runtime.child.kill(); reject(new Error('Classifier timed out')); }, 45000);
    runtime.pending.set(id, { resolve, reject, timer });
    runtime.child.stdin!.write(JSON.stringify({ id, imageBase64 }) + '\n');
  });
}

function shouldUsePersistentWorker() {
  return process.argv.some(value => /next(?:-server)?/i.test(value));
}
export async function classifyPlantImage(photoDataUri: string): Promise<ClassifierResult> {
  // File type/size/data validation happens before this function. The local
  // classifier must never depend on Gemini availability.
  const base = { isPlant: true, threshold: CLASSIFIER_THRESHOLD, method: 'EfficientNet-B4 / PlantVillage' as const };
  const inferenceStarted = performance.now();
  const result = shouldUsePersistentWorker() ? await runPersistent(photoDataUri.split(',')[1]) : await new Promise<{ top: ClassScore[]; modelRevision: string; unsupported?: boolean }>((resolve, reject) => {
    const child = spawn(process.env.SMART_CROP_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [path.join(process.cwd(), 'ml', 'infer.py')], { windowsHide: true, stdio: ['pipe','pipe','pipe'] });
    let output = '', settled = false;
    const timeout = setTimeout(() => { child.kill(); done(new Error('Classifier timed out')); }, 45000);
    function done(error?: Error) {
      if (settled) return; settled = true; clearTimeout(timeout);
      if (error) { reject(error); return; }
      try { const parsed = JSON.parse(output); if (parsed.error || !Array.isArray(parsed.top) || parsed.classCount !== 38 || (!parsed.unsupported && (parsed.top.length !== 3 || Math.abs(parsed.scoreSum - 1) > 1e-5))) throw Error(); if (process.env.NODE_ENV !== 'production' && parsed._timings) for (const [stage, ms] of Object.entries(parsed._timings)) console.info(`[timing] diagnosis.${stage} ${ms}ms`); resolve({ top: parsed.top, modelRevision: parsed.modelRevision, unsupported: parsed.unsupported === true }); }
      catch { reject(new Error('Invalid classifier response')); }
    }
    child.on('error', () => done(new Error('Classifier runtime unavailable')));
    child.stdout.on('data', chunk => { output += chunk; if (output.length > 20000) { child.kill(); done(new Error('Invalid classifier response')); } });
    child.stderr.on('data', () => {}); // No photo/trace logging.
    child.on('close', code => done(code === 0 ? undefined : new Error('Classifier failed')));
    child.stdin.on('error', () => done(new Error('Classifier input failed')));
    child.stdin.end(JSON.stringify({ imageBase64: photoDataUri.split(',')[1] }));
  });
  if (process.env.NODE_ENV !== 'production') console.info(`[timing] diagnosis.classifier-process ${Math.round(performance.now() - inferenceStarted)}ms`);
  if (result.unsupported) return { ...base, isPlant: false, modelRevision: result.modelRevision, status: 'unknown', top: [] };
  return { ...base, ...result, status: acceptClassification(result.top) ? 'classified' : 'unknown' };
}
