type AiErrorCategory = 'configuration' | 'quota' | 'rate-limit' | 'unavailable' | 'timeout' | 'authentication' | 'schema' | 'unknown';

export class AiServiceError extends Error {
  readonly category: AiErrorCategory;
  readonly operation: string;
  readonly attempts: number;
  constructor(category: AiErrorCategory, operation: string, attempts: number) {
    super(`AI request failed (${category})`);
    this.name = 'AiServiceError';
    this.category = category;
    this.operation = operation;
    this.attempts = attempts;
  }
}

function normalizeModel(value: string) {
  const trimmed = value.trim();
  return trimmed.startsWith('googleai/') ? trimmed : `googleai/${trimmed}`;
}

// This default was verified against the configured provider and Genkit 1.0.4 on
// 2026-09-19. Deployments can override it without changing application code.
export const primaryAiModel = normalizeModel(process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite');
export const fallbackAiModel = process.env.GEMINI_FALLBACK_MODEL?.trim()
  ? normalizeModel(process.env.GEMINI_FALLBACK_MODEL)
  : undefined;
export const aiTimeoutMs = Math.max(5_000, Math.min(120_000, Number(process.env.GEMINI_TIMEOUT_MS) || 35_000));

export function classifyAiError(error: unknown): AiErrorCategory {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (/AI is not configured|API.?key.*missing/i.test(text)) return 'configuration';
  if (/per.?minute|per.?second|rate.?limit/i.test(text)) return 'rate-limit';
  if (/quota|RESOURCE_EXHAUSTED/i.test(text)) return 'quota';
  if (/429|rate.?limit/i.test(text)) return 'rate-limit';
  if (/404|NOT_FOUND|503|UNAVAILABLE|model.*(?:not found|unavailable)/i.test(text)) return 'unavailable';
  if (/timeout|timed out|AbortError/i.test(text)) return 'timeout';
  if (/401|403|UNAUTHENTICATED|PERMISSION_DENIED|API.?key.*invalid/i.test(text)) return 'authentication';
  if (/schema|parse|invalid.*(?:json|output)|validation/i.test(text)) return 'schema';
  return 'unknown';
}

function providerStatus(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return text.match(/\b(400|401|403|404|408|409|429|500|502|503|504)\b/)?.[1] ?? 'none';
}

function diagnostic(event: 'start' | 'success' | 'failure', values: Record<string, string | number | boolean>) {
  // Deliberately excludes prompts, farmer data, responses and credentials.
  console.info(`[ai] ${event} ${Object.entries(values).map(([key, value]) => `${key}=${String(value).replace(/\s+/g, '_')}`).join(' ')}`);
}

function withTimeout<T>(work: Promise<T>, timeoutMs: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('AI request timed out')), timeoutMs);
    work.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

export async function runWithAiFallback<T>(
  operation: string,
  execute: (model: string) => Promise<T>,
  options: { primary?: string; fallback?: string; timeoutMs?: number; maxRetries?: number; wait?: (ms: number) => Promise<void> } = {},
) {
  const primary = options.primary ? normalizeModel(options.primary) : primaryAiModel;
  const fallback = options.fallback ? normalizeModel(options.fallback) : fallbackAiModel;
  const models = [primary, ...(fallback && fallback !== primary ? [fallback] : [])];
  let lastCategory: AiErrorCategory = 'unknown';
  let attempts = 0;
  const wait = options.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  for (let index = 0; index < models.length; index++) {
    const model = models[index];
    const retries = Math.min(1, Math.max(0, options.maxRetries ?? 1));
    for (let retry = 0; retry <= retries; retry++) {
    attempts++;
    const started = performance.now();
    diagnostic('start', { operation, attempt: attempts, model });
    try {
      const result = await withTimeout(execute(model), options.timeoutMs ?? aiTimeoutMs);
      diagnostic('success', { operation, attempt: attempts, model, durationMs: Math.round(performance.now() - started) });
      return result;
    } catch (error) {
      lastCategory = classifyAiError(error);
      diagnostic('failure', { operation, attempt: attempts, model, durationMs: Math.round(performance.now() - started), category: lastCategory, status: providerStatus(error), timeout: lastCategory === 'timeout', quota: lastCategory === 'quota' });
      const header = (error as any)?.response?.headers?.get?.('retry-after') ?? (error as any)?.headers?.['retry-after'];
      const delay = header == null ? 750 : /^\d+(?:\.\d+)?$/.test(String(header)) ? Number(header) * 1000 : Math.max(0, Date.parse(String(header)) - Date.now());
      // One bounded retry for temporary capacity/rate limits. Exhausted quota is
      // not retried, and a timed-out request cannot spawn another overlapping call.
      if (retry < retries && ['rate-limit', 'unavailable'].includes(lastCategory) && Number.isFinite(delay) && delay <= 10_000) {
        await wait(Math.max(0, delay));
        continue;
      }
      const mayFallback = ['quota', 'rate-limit', 'unavailable'].includes(lastCategory);
      if (!mayFallback || index === models.length - 1) throw new AiServiceError(lastCategory, operation, attempts);
      break;
    }
    }
  }
  throw new AiServiceError(lastCategory, operation, models.length);
}

export function runAiPrompt<TInput, TOutput>(operation: string, prompt: (input: TInput, options?: {model?: string}) => Promise<TOutput>, input: TInput) {
  return runWithAiFallback(operation, model => prompt(input, { model }));
}

export function farmerAiError(language: string, error: unknown) {
  void language;
  const category = error instanceof AiServiceError ? error.category : classifyAiError(error);
  return { category, message: 'AI advice is unavailable. Please retry.' };
}
