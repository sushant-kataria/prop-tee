// Calls Gemini generateContent with retries and model fallback, so the AI
// assistant keeps answering when Google says a model is busy (503/429).
// No Deno APIs here, so the logic can be tested with a fake fetch.

export type GeminiResult =
  | { ok: true; text: string; model: string; tries: number }
  | { ok: false; busy: boolean; tries: number; lastStatus: number | null };

export interface GeminiOptions {
  apiKey: string;
  /** Models in order: the main one first, then fallbacks. */
  models: string[];
  /** Tries for the first model; every fallback gets `fallbackTries`. */
  primaryTries?: number;
  fallbackTries?: number;
  /** Whole-call budget, so we stay well inside the edge function limits. */
  deadlineMs?: number;
  /** Longest a single Gemini call may take. */
  perCallTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (...args: unknown[]) => void;
}

// Statuses that mean "busy or a passing hiccup": worth trying again.
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
// Statuses that mean "this model is not available to this key": try the next model.
const SKIP_MODEL = new Set([403, 404]);

export function buildModelList(primary: string, fallbacks: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of [primary, ...fallbacks]) {
    const name = m.trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

function backoffMs(attempt: number, retryAfter: string | null): number {
  const fromHeader = retryAfter ? Number(retryAfter) * 1000 : NaN;
  const base = Number.isFinite(fromHeader) && fromHeader > 0 ? fromHeader : 600 * 2 ** attempt;
  return Math.min(base, 3000) + Math.floor(Math.random() * 250);
}

function looksLikeModelMissing(status: number, body: string): boolean {
  if (status !== 400) return false;
  return /not found|is not supported|unknown model|invalid model/i.test(body);
}

export async function generateWithFallback(
  prompt: string,
  opts: GeminiOptions
): Promise<GeminiResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? (() => Date.now());
  const log = opts.log ?? ((...a: unknown[]) => console.error(...a));
  const primaryTries = opts.primaryTries ?? 3;
  const fallbackTries = opts.fallbackTries ?? 2;
  const deadline = now() + (opts.deadlineMs ?? 45_000);
  const perCallTimeout = opts.perCallTimeoutMs ?? 25_000;

  let tries = 0;
  let sawBusy = false;
  let lastStatus: number | null = null;

  for (let i = 0; i < opts.models.length; i++) {
    const model = opts.models[i];
    const maxTries = i === 0 ? primaryTries : fallbackTries;

    for (let attempt = 0; attempt < maxTries; attempt++) {
      const remaining = deadline - now();
      if (remaining < 2_000) {
        log(`Gemini: out of time after ${tries} tries`);
        return { ok: false, busy: sawBusy, tries, lastStatus };
      }

      tries++;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(perCallTimeout, remaining));
      let res: Response;
      try {
        res = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(opts.apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
            signal: controller.signal,
          }
        );
      } catch (err) {
        clearTimeout(timer);
        // Network error or our own timeout: treat like "busy".
        sawBusy = true;
        lastStatus = null;
        log(`Gemini ${model} try ${attempt + 1} failed: ${(err as Error)?.name || err}`);
        if (attempt + 1 < maxTries) await sleep(backoffMs(attempt, null));
        continue;
      }
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const parts = data?.candidates?.[0]?.content?.parts;
        const text = Array.isArray(parts)
          ? parts.map((p: { text?: string }) => p?.text || "").join("").trim()
          : "";
        if (i > 0 || attempt > 0) {
          log(`Gemini answered with ${model} after ${tries} tries`);
        }
        return { ok: true, text, model, tries };
      }

      lastStatus = res.status;
      const body = await res.text().catch(() => "");
      log(`Gemini ${model} try ${attempt + 1} returned ${res.status}:`, body.slice(0, 500));

      if (RETRYABLE.has(res.status)) {
        sawBusy = true;
        if (attempt + 1 < maxTries) await sleep(backoffMs(attempt, res.headers.get("retry-after")));
        continue;
      }
      if (SKIP_MODEL.has(res.status) || looksLikeModelMissing(res.status, body)) {
        break; // this model is not usable with this key; move to the next one
      }
      // Anything else (bad request, bad key) won't be fixed by another model.
      return { ok: false, busy: false, tries, lastStatus };
    }
  }

  return { ok: false, busy: sawBusy, tries, lastStatus };
}
