/** Explicit command-only boundary: do not reorder or drain unrelated commands. */
import {applyCommands} from './command';
import {runAtomicTick} from './tickTransaction';
import type {WorldState} from './state';
import {isCurrentRuleset} from './ruleset';

const tactical=new Set(['travelUnits','redirectUnits','haltUnits','attackUnits','attackMarchUnits','syncTravelUnits','paceTravelUnits','redeployUnits','seaTransportUnits','withdrawUnits','appendTravelWaypoint']);
export function canCommitTacticalOrders(w:WorldState):boolean{
  return w.runtime.commandsSinceLastTick.every(c=>c.issuer==='player'&&tactical.has(c.type));
}
export function commitTacticalOrders(w:WorldState):number{
  if(!isCurrentRuleset(w.runtime.rulesetVersion))throw new Error('world ruleset does not match engine');
  const commands=w.runtime.commandsSinceLastTick;
  if(!commands.length)return 0;
  if(!canCommitTacticalOrders(w))throw new Error('Non-tactical orders pending; advance one day to apply them in FIFO order');
  runAtomicTick(w,()=>{
    applyCommands(w,commands);
    w.runtime.commandsSinceLastTick=[];
  });
  return commands.length;
}
