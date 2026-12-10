/**
 * Hold the event loop open while a product promise waits on an unref'd timer.
 *
 * `waitForGenres` (app.tsx) arms its bounded wait with an unref'd timer on
 * purpose — «Node must not be kept alive by a question nobody is waiting for».
 * In the host this runs in (Chromium, Spotify) the loop is always alive, so the
 * deadline fires. Under `node --test` on Node 22 (the version CI pins) nothing
 * else refs the loop, the unref'd timer never fires, and the runner cancels the
 * awaiting test:
 *
 *   failureType: 'cancelledByParent'
 *   error: 'Promise resolution is still pending but the event loop has already resolved'
 *
 * Node 24 happens to keep the loop alive around a running test, so the same
 * file is green locally and red in CI. Holding one ref for the duration of the
 * await restores the host's environment; it changes no assertion and no budget.
 */
export async function withLiveLoop(promise) {
  // Ref'd, generous: the awaited product deadline is the only thing that ends
  // the wait we care about; this only keeps the clock running.
  const hold = setTimeout(() => {}, 600_000);
  try {
    return await promise;
  } finally {
    clearTimeout(hold);
  }
}
