const waiting = new Map<string, Promise<unknown>>();

/** Runs the jobs that share a key after each other, for work that is "look, then write" and must not overlap with itself. Per process. */
export async function inTurn<T>(key: string, job: () => Promise<T>): Promise<T> {
  const run = (waiting.get(key) ?? Promise.resolve()).then(job);
  const tail = run.catch(() => undefined);
  waiting.set(key, tail);
  try {
    return await run;
  } finally {
    if (waiting.get(key) === tail) waiting.delete(key);
  }
}
