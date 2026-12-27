/**
 * Persistence for the in-progress workout (AsyncStorage, one draft per signed-in user, versioned).
 * Writes are debounced; every call is wrapped so a storage failure can never crash or lose the in-memory workout.
 */
import { loadRaw, removeRaw, saveRawStrict } from './storage';
import { draftKey, parseDraft, serializeDraft, type WorkoutDraft } from '@shared/utils/workoutDraftCore';

export async function loadDraft(userId: string): Promise<WorkoutDraft | null> {
  return parseDraft(await loadRaw(draftKey(userId)), userId);
}

export async function saveDraft(draft: WorkoutDraft): Promise<boolean> {
  try {
    await saveRawStrict(draftKey(draft.userId), serializeDraft({ ...draft, savedAt: Date.now() }));
    notify();
    return true;
  } catch {
    return false;
  }
}

export async function clearDraft(userId: string): Promise<void> {
  await removeRaw(draftKey(userId));
  notify();
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => { try { l(); } catch { /* ignore */ } });
}
/** Lets the resume card refresh when the draft changes or is cleared. */
export function subscribeDraft(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export interface DraftWriter {
  /** Queue the latest snapshot; written after `delayMs` of quiet. */
  schedule(build: () => WorkoutDraft): void;
  /** Write the pending snapshot now (app going to background, leaving the screen). */
  flush(): Promise<boolean>;
  /** Stop all further writes (workout finished or discarded) so a late timer can't resurrect the draft. */
  close(): void;
}

export function createDraftWriter(delayMs = 700): DraftWriter {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: (() => WorkoutDraft) | null = null;
  let closed = false;
  const write = async (): Promise<boolean> => {
    const build = pending;
    pending = null;
    if (!build || closed) return true;
    return saveDraft(build());
  };
  return {
    schedule(build) {
      if (closed) return;
      pending = build;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; void write(); }, delayMs);
    },
    async flush() {
      if (timer) { clearTimeout(timer); timer = null; }
      return write();
    },
    close() {
      closed = true;
      pending = null;
      if (timer) { clearTimeout(timer); timer = null; }
    },
  };
}
