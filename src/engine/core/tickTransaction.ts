// G0 checkpoint prototype for the existing synchronous, mutable live engine.
// The successful path keeps existing object identities and execution order.
// Do not use save/load as a checkpoint: it drops derived and runtime state.
import type { WorldState } from './state';
import { PCG32 } from './rng';

export function checkpointWorld(w: WorldState): WorldState {
  // Structured clone preserves Map/Set/arrays but not custom class prototypes.
  // Restore every cached PCG32 explicitly from its current stream position.
  const snapshot = structuredClone({...w, runtime: {...w.runtime, rngCache: {}}}) as WorldState;
  for (const [key, rng] of Object.entries(w.runtime.rngCache)) {
    snapshot.runtime.rngCache[key] = PCG32.fromParts(rng.toParts());
  }
  return snapshot;
}

/** Atomicity covers mutations to the declared WorldState only, not external
 * effects or swallowed exceptions. On rollback the root world identity is
 * stable; callers must reacquire nested references. No automatic retry.
 */
export function runAtomicTick(w: WorldState, execute: () => void): void {
  const before = checkpointWorld(w);
  try {
    execute();
  } catch (error) {
    Object.assign(w, before);
    throw error;
  }
}
