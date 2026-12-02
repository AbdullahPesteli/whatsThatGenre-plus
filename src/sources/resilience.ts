export const GENRE_TTL = 30 * 86400_000;
const SOURCE_MS = 3000;
// All three deadlines are measured from the start of the same track lookup.
export const FAST_MS = 2500;
export const LADDER_MS = 6000;
export const TOTAL_MS = 8000;
const RETRY_MS = 800;

export const isOnline = () =>
  typeof navigator === "undefined" || navigator.onLine !== false;

type Store = Pick<Storage, "getItem" | "setItem">;
type Counter = { ok: number; fail: number; lastErr: string | null };

// Fixed categories only: never persist a URL, query, or upstream error message.
export function diagnose(
  store: Store | undefined,
  source: string,
  error?: string,
) {
  try {
    if (store?.getItem("wtg:diag") !== "1") return;
    const key = "wtg:diag:v1";
    const parsed = JSON.parse(store.getItem(key) ?? "null");
    const counters: Record<string, Counter> = { __proto__: null, ...parsed };
    const old = counters[source];
    counters[source] = {
      ok: (Number(old?.ok) || 0) + (error ? 0 : 1),
      fail: (Number(old?.fail) || 0) + (error ? 1 : 0),
      lastErr: error ?? old?.lastErr ?? null,
    };
    store.setItem(key, JSON.stringify(counters));
  } catch {
    // Diagnostics must never affect lookups.
  }
}

export function abortable<T>(
  work: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
    void work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", stop));
  });
}

export function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

export async function sourceBudget<T>(
  parent: AbortSignal,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const clock = new AbortController();
  const timer = setTimeout(
    () => clock.abort(new DOMException("Source timed out", "TimeoutError")),
    SOURCE_MS,
  );
  const signal = AbortSignal.any([parent, clock.signal]);
  try {
    signal.throwIfAborted();
    return await abortable(run(signal), signal);
  } finally {
    clearTimeout(timer);
  }
}

/** Keep the searching row visible until the terminal deadline, even on a quick miss. */
export async function waitForGenreMiss(started: number, signal: AbortSignal) {
  const remaining = TOTAL_MS - (performance.now() - started);
  if (remaining <= 0 || signal.aborted) return;
  try {
    await pause(remaining, signal);
  } catch (error) {
    if (!signal.aborted) throw error;
  }
}

/** One shared deadline, including the one retry delay. */
export async function withinGenreDeadline<T>(
  run: (signal: AbortSignal) => Promise<T>,
  parent: AbortSignal | undefined,
  totalMs: number,
): Promise<T | undefined> {
  const clock = new AbortController();
  const timer = setTimeout(
    () => clock.abort(new DOMException("Lookup timed out", "TimeoutError")),
    totalMs,
  );
  const signal = parent
    ? AbortSignal.any([parent, clock.signal])
    : clock.signal;
  try {
    signal.throwIfAborted();
    return await abortable(run(signal), signal);
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    clearTimeout(timer);
  }
}

export const retryDelay = (signal: AbortSignal) => pause(RETRY_MS, signal);
export const errorCode = (error: unknown) =>
  (error as { name?: string } | undefined)?.name === "TimeoutError"
    ? "timeout"
    : "network";
