import type {Unit,WorldState} from '../core/state';
import {chooseRetreatProvince} from '../systems/combat';
import {isCombatPresent,segmentDays,type MovementEdit} from '../systems/movement';
export function planManualWithdrawal(w:WorldState,u:Unit):(MovementEdit&{withdrawalTarget:number})|null{
  if(u.destroyed||u.encircled||u.withdrawalTarget!==undefined||!w.runtime.activeBattles.has(u.loc)||!isCombatPresent(w,u))return null;
  const to=chooseRetreatProvince(w,u);
  if(to===null)return null;
  const days=segmentDays(w,u.loc,to,u);
  return Number.isFinite(days)&&days>0?{path:[u.loc,to],segIdx:0,segProgress:0,segDays:days,withdrawalTarget:to}:null;
}
