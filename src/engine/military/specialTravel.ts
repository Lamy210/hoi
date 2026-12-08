import type {WorldState,Unit} from '../core/state';
import {findPath,segmentDays,REDEPLOY_MIN_INFRA,type MovementEdit} from '../systems/movement';
import {unitSpeedMultiplier} from './unitComposition';
export type SpecialTravelMode='paced'|'redeploy';
export interface SpecialTravelEntry{unitId:number;plan:MovementEdit;speedCap?:number}
export interface SpecialTravelPlan{reason:string|null;units:SpecialTravelEntry[]}
/** Same-origin formation pace, or abstract own-infrastructure redeployment.
 * No rail catalog, sea passage, teleportation or increased strength. */
export function planSpecialTravel(w:WorldState,ids:unknown,target:unknown,mode:SpecialTravelMode):SpecialTravelPlan{
  const fail=(reason:string):SpecialTravelPlan=>({reason,units:[]});
  if(!Array.isArray(ids)||ids.length<(mode==='paced'?2:1)||ids.length>256||!ids.every(Number.isSafeInteger)||new Set(ids).size!==ids.length)return fail('badParams');
  if(typeof target!=='number'||!Number.isInteger(target)||target<0||target>=w.prov.count)return fail('badTarget');
  const country=w.playerCountry;
  if(w.wars.some(x=>x.status!=='ended'&&(x.aggressor===country||x.defender===country)))return fail('syncRequiresPeace');
  const units:Unit[]=[];
  for(const id of [...ids].sort((a,b)=>a-b)){
    const u=w.units.find(x=>x.id===id&&!x.destroyed&&x.owner===country);
    if(!u)return fail('notYourUnit');
    if(u.path.length||u.encircled||w.runtime.activeBattles.has(u.loc)||w.subdayBoundary?.includes(u.id))return fail('unitBusy');
    if(u.loc===target)return fail('alreadyAtTarget');
    units.push(u);
  }
  if(mode==='paced'&&units.some(u=>u.loc!==units[0].loc))return fail('sameOriginRequired');
  const speedCap=mode==='paced'?Math.min(...units.map(u=>unitSpeedMultiplier(w,u))):undefined;
  const entries:SpecialTravelEntry[]=[];
  for(const u of units){
    const path=findPath(w,u.loc,target,country,false,true,mode==='redeploy'?REDEPLOY_MIN_INFRA:0);
    if(!path||path.length<2)return fail('noPath');
    const temp:Unit={...u,travelMode:mode,travelSpeedCap:speedCap};
    const segDays=segmentDays(w,path[0],path[1],temp);
    if(!Number.isFinite(segDays)||segDays<=0)return fail('noPath');
    entries.push({unitId:u.id,plan:{path,segIdx:0,segProgress:0,segDays},speedCap});
  }
  return {reason:null,units:entries};
}
