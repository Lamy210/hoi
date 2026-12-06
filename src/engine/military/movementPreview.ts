import {validateCommandPreview} from '../core/command';
import {atWar,type Unit,type WorldState} from '../core/state';
import {formatDate} from '../clock/date';
import {planSynchronizedTravel} from './synchronizedTravel';
import {canEnterProvince,findPath,planMovementEdit,segmentDays,isPeacefulMovementEdge,awaitingHostileOccupation,planOffensiveMarch,type MovementEdit} from '../systems/movement';

export interface MovementEstimate {unitId:number;route:number[];days:number;arrivalDate:string;waitDays?:number}
export type MovementPreview = {tick:number;target:number;kind:'travelUnits'|'redirectUnits'|'attackUnits'|'attackMarchUnits'|'syncTravelUnits';reason:string|null;units:MovementEstimate[]};

/** Daily adapter rounds continuous peaceful runs, isolating hostile edges at combat boundaries. */
export function estimateMovementDays(w:WorldState,u:Unit,plan:MovementEdit):number|null{
  let total=0,peacefulRun=0,hasPeaceful=false;
  const rounded=(n:number)=>Math.max(1,Math.ceil(n-1e-10));
  const flush=()=>{if(hasPeaceful){total+=rounded(peacefulRun);peacefulRun=0;hasPeaceful=false;}};
  for(let i=plan.segIdx;i<plan.path.length-1;i++){
    const from=plan.path[i],to=plan.path[i+1];
    if(!canEnterProvince(w,to,u.owner,true))return null;
    const duration=i===plan.segIdx?plan.segDays:segmentDays(w,from,to,u);
    const remaining=duration-(i===plan.segIdx?plan.segProgress:0);
    if(!Number.isFinite(remaining)||duration<=0)return null;
    if(isPeacefulMovementEdge(w,u.owner,from,to)){peacefulRun+=Math.max(0,remaining);hasPeaceful=true;}
    else{flush();total+=rounded(remaining);}
    if(!Number.isSafeInteger(total))return null;
  }
  flush();
  return Number.isSafeInteger(total)?total:null;
}
/** Estimate the remaining committed route without modifying state or promising combat success. */
export function activeMovementEstimate(w:WorldState,u:Unit):{days:number;arrivalDate:string}|null{
  if(u.destroyed||u.encircled||!u.path.length||u.segIdx<0||u.segIdx>=u.path.length-1||
     w.runtime.activeBattles.has(u.loc)||awaitingHostileOccupation(w,u))return null;
  const days=estimateMovementDays(w,u,u);
  const wait=Math.max(0,(u.departureTick??w.tick)-w.tick);
  return days===null?null:{days:days+wait,arrivalDate:formatDate(w.epochDays+w.tick+days+wait)};
}

export function previewMovement(w:WorldState,ids:unknown,target:number,synchronized=false):MovementPreview{
  if(synchronized){
    const plan=planSynchronizedTravel(w,ids,target);
    return {tick:w.tick,target,kind:'syncTravelUnits',reason:plan.reason,units:plan.units.map(e=>({unitId:e.unitId,route:e.plan.path,days:e.travelDays?plan.days:0,waitDays:e.waitDays,arrivalDate:formatDate(w.epochDays+w.tick+(e.travelDays?plan.days:0))}))};
  }
  const result:MovementPreview={tick:w.tick,target,kind:'travelUnits',reason:null,units:[]};
  if(!Array.isArray(ids)||!ids.length||ids.length>256||!ids.every(Number.isSafeInteger)||new Set(ids).size!==ids.length)
    return {...result,reason:'badParams'};
  if(!Number.isInteger(target)||target<0||target>=w.prov.count)return {...result,reason:'badTarget'};
  const selected=ids.map(id=>w.units.find(u=>u.id===id&&!u.destroyed&&u.owner===w.playerCountry));
  if(selected.some(u=>!u))return {...result,reason:'notYourUnit'};
  const units=selected as Unit[];
  result.kind=atWar(w,w.playerCountry,w.prov.controller[target])?'attackUnits':units.some(u=>u.path.length)?'redirectUnits':'travelUnits';
  if(result.kind==='attackUnits'&&validateCommandPreview(w,'attackUnits',{units:ids,target},'player')==='attackNotAdjacent')result.kind='attackMarchUnits';
  const reason=validateCommandPreview(w,result.kind,{units:ids,target},'player');
  if(reason!==null)return {...result,reason};
  for(const u of units){
    let plan:MovementEdit|null;
    if(result.kind==='redirectUnits')plan=planMovementEdit(w,u,target);
    else if(result.kind==='attackMarchUnits')plan=planOffensiveMarch(w,u,target);
    else{
      const path=result.kind==='attackUnits'?[u.loc,target]:findPath(w,u.loc,target,u.owner,false);
      plan=path?{path,segIdx:0,segProgress:0,segDays:path.length>1?segmentDays(w,path[0],path[1],u):0}:null;
    }
    if(!plan)return {...result,reason:'noPath',units:[]};
    const days=estimateMovementDays(w,u,plan);
    if(days===null)return {...result,reason:'noPath',units:[]};
    result.units.push({unitId:u.id,route:plan.path.length?plan.path.slice(plan.segIdx):[u.loc],days,arrivalDate:formatDate(w.epochDays+w.tick+days)});
  }
  return result;
}
