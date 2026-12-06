// The agent's failures, said in words a student can act on, and the short waits that get past "too many requests".
const RATE_LIMIT = /rate.?limit|usage limit|too many requests|\b429\b/i;
const OVERLOADED = /overloaded|\b529\b/i;

export function isRateLimit(e: unknown): boolean {
  return RATE_LIMIT.test(e instanceof Error ? e.message : String(e));
}

export function agentErrorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (RATE_LIMIT.test(msg))
    return "Claude got too many requests at once from your account (this happens when the tutor and other Claude windows are working together), and it kept refusing for about a minute. Wait a minute and send your message again; nothing from the lesson is lost. If it keeps happening for hours, your plan's usage limit was reached.";
  if (OVERLOADED.test(msg)) return "Claude is very busy right now. Wait a minute and send your message again.";
  return `Agent error: ${msg}`;
}

/** Runs a turn; when Claude refuses it for too many requests before the turn did anything, waits and runs it again.
 *  A turn that already drew or wrote something is never repeated, so nothing appears twice. */
export async function retryOnRateLimit(
  run: (progressed: () => void) => Promise<void>,
  opts: { delaysMs: number[]; wait(ms: number): Promise<void>; onRetry(ms: number): void },
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    let did = false;
    try {
      await run(() => {
        did = true;
      });
      return;
    } catch (e) {
      const ms = opts.delaysMs[attempt];
      if (did || ms === undefined || !isRateLimit(e)) throw e;
      opts.onRetry(ms);
      await opts.wait(ms);
    }
  }
}
