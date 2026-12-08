import {validateCommandPreview} from '../core/command';
import {atWar,type Unit,type WorldState} from '../core/state';
import {formatDate} from '../clock/date';
import {planSynchronizedTravel} from './synchronizedTravel';
import {planSeaTransfer} from '../naval/seaTransfer';
import {planSpecialTravel,type SpecialTravelMode} from './specialTravel';
import {canEnterProvince,findPath,planMovementEdit,segmentDays,isPeacefulMovementEdge,awaitingHostileOccupation,planOffensiveMarch,type MovementEdit} from '../systems/movement';

export interface HourlyForecast {hours:number;arrivalDateTime:string}
export interface MovementEstimate {unitId:number;route:number[];days:number;arrivalDate:string;waitDays?:number;hourly?:HourlyForecast}
export interface ActiveMovementEstimate {days:number;arrivalDate:string;hourly?:HourlyForecast}
export type MovementPreview = {tick:number;target:number;kind:'travelUnits'|'redirectUnits'|'attackUnits'|'attackMarchUnits'|'syncTravelUnits'|'paceTravelUnits'|'redeployUnits'|'seaTransportUnits';reason:string|null;units:MovementEstimate[]};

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
/** Frozen-condition forecast for the hourly progression path. Wartime arrivals
 * wait until midnight before the next edge; combat outcomes are not predicted.
 * `departureDay` is an optional absolute completed-day tick to wait through.
 */
export function estimateMovementHours(w:WorldState,u:Unit,plan:MovementEdit,departureDay?:number):HourlyForecast|null{
  const now=w.tick*24+(w.hourOfDay??0);
  if(!Number.isSafeInteger(now)||now<0)return null;
  let cursor=now;
  if(plan.path.length>1&&departureDay!==undefined)cursor=Math.max(cursor,departureDay*24);
  let peacefulHours=0,hasPeaceful=false;
  const round=(n:number)=>Math.max(1,Math.ceil(n-24e-10));
  const flush=()=>{if(hasPeaceful){cursor+=round(peacefulHours);peacefulHours=0;hasPeaceful=false;}};
  for(let i=plan.segIdx;i<plan.path.length-1;i++){
    const from=plan.path[i],to=plan.path[i+1];
    if(!canEnterProvince(w,to,u.owner,true))return null;
    const duration=i===plan.segIdx?plan.segDays:segmentDays(w,from,to,u);
    const remaining=duration-(i===plan.segIdx?plan.segProgress:0);
    if(!Number.isFinite(remaining)||duration<=0||remaining<0)return null;
    if(isPeacefulMovementEdge(w,u.owner,from,to)){peacefulHours+=remaining*24;hasPeaceful=true;}
    else{
      flush();cursor+=round(remaining*24);
      // Hourly contact resolves after each arrival; no forced wait to midnight.
      // Actual combat may add an unbounded delay.
    }
    if(!Number.isSafeInteger(cursor))return null;
  }
  flush();
  if(!Number.isSafeInteger(cursor)||cursor<now)return null;
  const date=formatDate(w.epochDays+Math.floor(cursor/24));
  return {hours:cursor-now,arrivalDateTime:date+' '+String(cursor%24).padStart(2,'0')+':00'};
}
/** Estimate the remaining committed route without modifying state or promising combat success. */
export function activeMovementEstimate(w:WorldState,u:Unit):ActiveMovementEstimate|null{
  if(u.destroyed||u.encircled||!u.path.length||u.segIdx<0||u.segIdx>=u.path.length-1||
     w.runtime.activeBattles.has(u.loc)||awaitingHostileOccupation(w,u)||w.subdayBoundary?.includes(u.id))return null;
  const days=estimateMovementDays(w,u,u);
  const wait=Math.max(0,(u.departureTick??w.tick)-w.tick);
  return days===null?null:{days:days+wait,arrivalDate:formatDate(w.epochDays+w.tick+days+wait),hourly:estimateMovementHours(w,u,u,u.departureTick)??undefined};
}

export function previewMovement(w:WorldState,ids:unknown,target:number,synchronized=false,specialMode?:SpecialTravelMode|'sea'):MovementPreview{
  if(specialMode==='sea'){
    const plan=planSeaTransfer(w,ids,target);
    return {tick:w.tick,target,kind:'seaTransportUnits',reason:plan.reason,units:plan.units.map(e=>{
      const u=w.units.find(u=>u.id===e.unitId)!;
      const route=[e.transit.origin,e.transit.target],edit={path:route,segIdx:0,segProgress:0,segDays:e.transit.durationHours/24};
      const days=Math.ceil(edit.segDays);
      return {unitId:u.id,route,days,arrivalDate:formatDate(w.epochDays+w.tick+days),hourly:estimateMovementHours(w,u,edit)??undefined};
    })};
  }
  if(specialMode==='paced'||specialMode==='redeploy'){
    const plan=planSpecialTravel(w,ids,target,specialMode);
    return {tick:w.tick,target,kind:specialMode==='paced'?'paceTravelUnits':'redeployUnits',reason:plan.reason,units:plan.units.map(e=>{
      const u=w.units.find(u=>u.id===e.unitId)!;
      const temp:Unit={...u,travelMode:specialMode,travelSpeedCap:e.speedCap};
      const days=estimateMovementDays(w,temp,e.plan)??0;
      return {unitId:e.unitId,route:e.plan.path,days,arrivalDate:formatDate(w.epochDays+w.tick+days),hourly:estimateMovementHours(w,temp,e.plan)??undefined};
    })};
  }
  if(synchronized){
    const plan=planSynchronizedTravel(w,ids,target);
    return {tick:w.tick,target,kind:'syncTravelUnits',reason:plan.reason,units:plan.units.map(e=>{
      const u=w.units.find(u=>u.id===e.unitId)!;
      return {unitId:e.unitId,route:e.plan.path,days:e.travelDays?plan.days:0,waitDays:e.waitDays,arrivalDate:formatDate(w.epochDays+w.tick+(e.travelDays?plan.days:0)),hourly:estimateMovementHours(w,u,e.plan,e.waitDays>0?w.tick+e.waitDays:undefined)??undefined};
    })};
  }
  const result:MovementPreview={tick:w.tick,target,kind:'travelUnits',reason:null,units:[]};
  if(!Array.isArray(ids)||!ids.length||ids.length>256||!ids.every(Number.isSafeInteger)||new Set(ids).size!==ids.length)
    return {...result,reason:'badParams'};
  if(!Number.isInteger(target)||target<0||target>=w.prov.count)return {...result,reason:'badTarget'};
  const selected=ids.map(id=>w.units.find(u=>u.id===id&&!u.destroyed&&u.owner===w.playerCountry));
  if(selected.some(u=>!u))return {...result,reason:'notYourUnit'};
  const units=selected as Unit[];
  if(units.some(u=>w.subdayBoundary?.includes(u.id)))return {...result,reason:'unitBusy'};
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
    result.units.push({unitId:u.id,route:plan.path.length?plan.path.slice(plan.segIdx):[u.loc],days,arrivalDate:formatDate(w.epochDays+w.tick+days),hourly:estimateMovementHours(w,u,plan)??undefined});
  }
  return result;
}
