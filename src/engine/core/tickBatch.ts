import type { Engine } from '../engine';

export interface TickBatchResult {
  completedTicks: number;
  appliedPlayerCommands: number;
  error?: string;
}

/** Worker batch boundary: each day is independently committed by atomicTicks.
 * Earlier successful days are never undone or replayed after a later failure.
 * The caller must supply an engine with atomicTicks enabled.
 */
export function runTickBatch(engine: Engine, ticks: unknown): TickBatchResult {
  if (typeof ticks !== 'number' || !Number.isSafeInteger(ticks) || ticks < 0 || ticks > 10000) {
    return {completedTicks: 0, appliedPlayerCommands: 0, error: 'Invalid tick count (0–10000)'};
  }
  let completedTicks = 0, appliedPlayerCommands = 0;
  while (completedTicks < ticks) {
    const pending = engine.world.runtime.commandsSinceLastTick.filter(c => c.issuer === 'player').length;
    try {
      engine.stepTick();
    } catch (error) {
      return {completedTicks, appliedPlayerCommands,
        error: 'Tick stopped after ' + completedTicks + ' committed day(s): ' + String(error)};
    }
    completedTicks++;
    appliedPlayerCommands += pending;
  }
  return {completedTicks, appliedPlayerCommands};
}

export interface HourBatchResult extends TickBatchResult {completedHours:number}
/** At most one midnight can be crossed in a request. Entire batch is atomic. */
export function runHourBatch(engine:Engine,hours:unknown):HourBatchResult{
  const fail=(error:string):HourBatchResult=>({completedHours:0,completedTicks:0,appliedPlayerCommands:0,error});
  if(typeof hours!=='number'||!Number.isSafeInteger(hours)||hours<0||hours>24)return fail('Invalid hour count (0–24)');
  const before=engine.world.tick;
  const pending=engine.world.runtime.commandsSinceLastTick.filter(c=>c.issuer==='player').length;
  try{engine.stepHours(hours);}catch(error){return fail('Hour batch rolled back: '+String(error));}
  const completedTicks=engine.world.tick-before;
  return {completedHours:hours,completedTicks,appliedPlayerCommands:completedTicks?pending:0};
}
