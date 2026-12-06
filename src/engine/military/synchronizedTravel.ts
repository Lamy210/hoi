import {type WorldState} from '../core/state';
import {findPath,segmentDays,type MovementEdit} from '../systems/movement';
import {estimateMovementDays} from './movementPreview';
export interface SynchronizedTravelEntry{unitId:number;plan:MovementEdit;travelDays:number;waitDays:number}
export interface SynchronizedTravelPlan{reason:string|null;days:number;units:SynchronizedTravelEntry[]}
/** Equal estimated arrival day, not increased speed. Peaceful land routes only. */
export function planSynchronizedTravel(w:WorldState,ids:unknown,target:unknown):SynchronizedTravelPlan{
  const fail=(reason:string):SynchronizedTravelPlan=>({reason,days:0,units:[]});
  if(!Array.isArray(ids)||ids.length<2||ids.length>256||!ids.every(Number.isSafeInteger)||new Set(ids).size!==ids.length)return fail('badParams');
  if(typeof target!=='number'||!Number.isInteger(target)||target<0||target>=w.prov.count)return fail('badTarget');
  const country=w.playerCountry;
  if(w.wars.some(x=>x.status!=='ended'&&(x.aggressor===country||x.defender===country)))return fail('syncRequiresPeace');
  const entries:SynchronizedTravelEntry[]=[];
  for(const id of [...ids].sort((a,b)=>a-b)){
    const u=w.units.find(x=>x.id===id&&!x.destroyed&&x.owner===country);
    if(!u)return fail('notYourUnit');
    if(u.path.length||u.encircled||w.runtime.activeBattles.has(u.loc))return fail('unitBusy');
    const path=findPath(w,u.loc,target,country,false,true);
    if(!path)return fail('noPath');
    const plan:MovementEdit={path:path.length>1?path:[],segIdx:0,segProgress:0,segDays:path.length>1?segmentDays(w,path[0],path[1],u):0};
    const travelDays=estimateMovementDays(w,u,plan);
    if(travelDays===null)return fail('noPath');
    entries.push({unitId:id,plan,travelDays,waitDays:0});
  }
  const days=Math.max(...entries.map(e=>e.travelDays));
  if(!days)return fail('alreadyAtTarget');
  for(const e of entries)if(e.travelDays>0)e.waitDays=days-e.travelDays;
  return {reason:null,days,units:entries};
}
