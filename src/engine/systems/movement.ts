// 移動システム — 合法性検証（A*）＋日次進行（military-system仕様）。
// 移動速度: speedKm = 60 + 28×infra、供給修正 ×(0.5+0.5×supplyEff)。
// 通行権（phase4-diplomacy-treaties）: access条約または同盟の相手領は通過可。
import { bakedDistanceKm } from '../core/num';
import { atWar, type Unit, type WorldState } from '../core/state';
import { getEdge } from '../map/adjacency';
import { unitSpeedMultiplier } from '../military/unitComposition';
import { weatherMoveMod } from './weather';
import {advanceSeaTransit} from '../naval/seaTransfer';
import { activeTreatyBetween, isAllied } from '../diplomacy/treaties';

const KM_PER_DEG_LAT = 111.19;
/** Abstract infrastructure transport, not a modeled railway network. */
export const REDEPLOY_SPEED_MULTIPLIER=3;
export const REDEPLOY_MIN_INFRA=3;
export const REDEPLOY_ORG_COST=20;
export function clearSpecialTravel(u:Unit):void{delete u.travelMode;delete u.travelSpeedCap;}

export function speedKmDay(infra: number): number {
  return 60 + 28 * infra;
}

export function supplySpeedMod(eff: number): number {
  return 0.5 + 0.5 * eff;
}

/** セグメント（from→to）の所要日数 */
export function segmentDays(w: WorldState, from: number, to: number, unit?: Unit): number {
  const e = getEdge(w, from, to);
  if (!e) return Infinity;
  const base=unit?unitSpeedMultiplier(w,unit):1;
  const multiplier=unit?.travelMode==='paced'?Math.min(base,unit.travelSpeedCap??base):unit?.travelMode==='redeploy'?base*REDEPLOY_SPEED_MULTIPLIER:base;
  const speed = speedKmDay(w.prov.infra[from]) * supplySpeedMod(w.runtime.supplyEff[from]) * weatherMoveMod(w, from) * multiplier;
  return e.km / speed;
}

/**
 * Shared movement-entry predicate. Garrison preflight must use exactly the
 * same rules as A*, including the at-war precedence over treaty access.
 */
export function canEnterProvince(
  w:WorldState,p:number,country:number,allowHostile:boolean,
):boolean {
  const ctrl=w.prov.controller[p];
  if(ctrl===country)return true;
  if(atWar(w,country,ctrl))return allowHostile;
  if(activeTreatyBetween(w,country,ctrl,'access'))return true;
  if(isAllied(w,country,ctrl))return true;
  return false;
}

/**
 * A*経路探索。敵国支配プロヴィンスは「目的地」以外通過不可（未開戦国は通過可）。
 * 戻り値: プロヴィンス列（from含む）またはnull（到達不可）。
 */
export function findPath(
  w: WorldState,
  from: number,
  to: number,
  country: number,
  allowHostile = true,
  landOnly = false,
  ownInfraMin=0,
): number[] | null {
  if(ownInfraMin>0&&(w.prov.controller[from]!==country||w.prov.infra[from]<ownInfraMin||w.prov.controller[to]!==country||w.prov.infra[to]<ownInfraMin))return null;
  if (from === to) return [from];
  const n = w.prov.count;
  const g = new Array<number>(n).fill(Infinity);
  const f = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const open: number[] = [from];
  const inOpen = new Array<boolean>(n).fill(false);
  const closed = new Array<boolean>(n).fill(false);
  const passable = (p: number): boolean => canEnterProvince(w,p,country,allowHostile)&&(!ownInfraMin||(w.prov.controller[p]===country&&w.prov.infra[p]>=ownInfraMin));
  const h = (p: number): number => {
    return bakedDistanceKm(
      w.prov.cx[p], w.prov.cy[p], w.prov.cosLat[p],
      w.prov.cx[to], w.prov.cy[to], w.prov.cosLat[to],
      KM_PER_DEG_LAT,
    ) / (60 + 28 * 5);
  };
  g[from] = 0;
  f[from] = h(from);
  inOpen[from] = true;
  while (open.length > 0) {
    // 最小f探索（n小のため線形）
    let bi = 0;
    for (let i = 1; i < open.length; i++) {
      if (f[open[i]] < f[open[bi]]) bi = i;
    }
    const u = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    inOpen[u] = false;
    if (u === to) {
      const path: number[] = [];
      let cur = to;
      while (cur !== -1) {
        path.push(cur);
        cur = prev[cur];
      }
      path.reverse();
      return path;
    }
    closed[u] = true;
    for (let i = w.adj.offsets[u]; i < w.adj.offsets[u + 1]; i++) {
      const v = w.adj.targets[i];
      if (landOnly && w.adj.strait[i]) continue;
      if (closed[v]) continue;
      if (!passable(v)) continue;
      const seg = segmentDays(w, u, v);
      if (!Number.isFinite(seg)) continue;
      const ng = g[u] + seg;
      if (ng < g[v]) {
        g[v] = ng;
        f[v] = ng + h(v);
        prev[v] = u;
        if (!inOpen[v]) {
          open.push(v);
          inOpen[v] = true;
        }
      }
    }
  }
  return null;
}

export function registerMovementSystem(): void {
  // 戦闘システムがtickMovementを呼び出す（移動→戦闘→占領の順序保証）。
  // 単独登録は不要のため空実装（systems/index.tsでは呼ばない）。
}

/** True only for a non-hostile edge; combat must observe hostile arrivals before any onward movement. */
export function isPeacefulMovementEdge(w:WorldState,owner:number,from:number,to:number):boolean{
  // Until combat is subdaily, simultaneous enemy arrivals are not observable
  // at intermediate friendly provinces. Conservatively isolate every edge for a belligerent.
  return !w.wars.some(war=>war.status!=='ended'&&(war.aggressor===owner||war.defender===owner))&&
    !atWar(w,owner,w.prov.controller[from])&&!atWar(w,owner,w.prov.controller[to]);
}
/** Intermediate hostile arrival: a remaining route is intent, not transit. */
export function awaitingHostileOccupation(w:WorldState,u:Unit):boolean{
  return u.path.length>0&&u.segProgress===0&&atWar(w,u.owner,w.prov.controller[u.loc]);
}
export function waitingForDeparture(w:WorldState,u:Unit):boolean{
  return u.path.length>0&&u.departureTick!==undefined&&w.tick<=u.departureTick;
}
export function safeWithdrawalDestination(w:WorldState,u:Unit,target:number):boolean{
  const edge=getEdge(w,u.loc,target);
  return !!edge&&!edge.strait&&w.prov.controller[target]===u.owner&&
    !w.units.some(x=>!x.destroyed&&x.loc===target&&atWar(w,u.owner,x.owner));
}
export function isWithdrawing(u:Unit):boolean{
  return u.withdrawalTarget!==undefined&&u.path.length===2&&u.segIdx===0&&u.path[0]===u.loc&&u.path[1]===u.withdrawalTarget;
}
export function isCombatPresent(w:WorldState,u:Unit):boolean{
  return !u.destroyed&&!u.seaTransit&&(u.path.length===0||awaitingHostileOccupation(w,u)||waitingForDeparture(w,u)||isWithdrawing(u)||!!w.subdayBoundary?.includes(u.id));
}
export function planOffensiveMarch(w:WorldState,u:Unit,target:number):MovementEdit|null{
  if(!Number.isInteger(target)||target<0||target>=w.prov.count||!atWar(w,u.owner,w.prov.controller[target]))return null;
  const path=findPath(w,u.loc,target,u.owner,true,true);
  if(!path||path.length<2)return null;
  const segDays=segmentDays(w,path[0],path[1],u);
  return Number.isFinite(segDays)&&segDays>0?{path,segIdx:0,segProgress:0,segDays}:null;
}
const MOVEMENT_EPSILON=1e-10;
/** Advance one division using a bounded time budget in days. Hour slices may use 1/24.
 * No carry across hostile edges: the caller must resolve combat/occupation at that boundary.
 * Does not apply combat, economy or calendar time.
 */
export function advanceMovementSlice(w:WorldState,u:Unit,budgetDays:number,dayTick=w.tick):{usedDays:number;combatBoundary:boolean}{
  if(!Number.isFinite(budgetDays)||budgetDays<0||budgetDays>1)throw new Error('invalid movement time budget');
  if(u.seaTransit)return advanceSeaTransit(w,u,budgetDays);
  let remaining=budgetDays,combatBoundary=false;
  if(u.travelMode!==undefined){
    const invalid=!u.path.length||u.destroyed||u.encircled||w.wars.some(x=>x.status!=='ended'&&(x.aggressor===u.owner||x.defender===u.owner))||u.path.slice(u.segIdx).some(p=>!canEnterProvince(w,p,u.owner,false)||(u.travelMode==='redeploy'&&(w.prov.controller[p]!==u.owner||w.prov.infra[p]<REDEPLOY_MIN_INFRA)));
    if(invalid){clearSpecialTravel(u);u.path=[];u.segIdx=0;u.segProgress=0;u.segDays=0;return {usedDays:0,combatBoundary:false};}
  }
  const withdrawing=isWithdrawing(u);
  if(u.withdrawalTarget!==undefined&&(!withdrawing||u.destroyed||u.encircled||!safeWithdrawalDestination(w,u,u.withdrawalTarget))){
    delete u.withdrawalTarget;u.path=[];u.segIdx=0;u.segProgress=0;u.segDays=0;
    return {usedDays:0,combatBoundary:false};
  }
  if(u.departureTick!==undefined){
    // A war or invalidated peaceful route cancels the scheduled move before departure.
    if(!u.path.length||u.destroyed||u.encircled||w.wars.some(x=>x.status!=='ended'&&(x.aggressor===u.owner||x.defender===u.owner))||u.path.some(p=>!canEnterProvince(w,p,u.owner,false))){
      delete u.departureTick;u.path=[];u.segIdx=0;u.segProgress=0;u.segDays=0;
      return {usedDays:0,combatBoundary:false};
    }
    if(u.path.length&&dayTick<=u.departureTick)return {usedDays:0,combatBoundary:false};
    delete u.departureTick;
  }
  if(u.destroyed||u.encircled||(!withdrawing&&awaitingHostileOccupation(w,u)))return {usedDays:0,combatBoundary:awaitingHostileOccupation(w,u)};
  while(remaining>MOVEMENT_EPSILON&&u.path.length&&u.segIdx<u.path.length-1){
    const from=u.loc,to=u.path[u.segIdx+1];
    if(!canEnterProvince(w,to,u.owner,true)){
      u.path=[];u.segIdx=0;u.segProgress=0;u.segDays=0;break;
    }
    if(!Number.isFinite(u.segDays)||u.segDays<=0||!Number.isFinite(u.segProgress)||u.segProgress<0)
      throw new Error('invalid movement segment');
    const peaceful=isPeacefulMovementEdge(w,u.owner,from,to);
    const needed=Math.max(0,u.segDays-u.segProgress);
    if(needed>remaining+MOVEMENT_EPSILON){u.segProgress+=remaining;remaining=0;break;}
    remaining=Math.max(0,remaining-needed);
    u.loc=to;u.segIdx++;u.segProgress=0;
    if(u.segIdx>=u.path.length-1){u.path=[];u.segDays=0;delete u.withdrawalTarget;clearSpecialTravel(u);}
    else u.segDays=segmentDays(w,u.path[u.segIdx],u.path[u.segIdx+1],u);
    if(!peaceful){combatBoundary=true;break;}
    if(u.path.length&&!isPeacefulMovementEdge(w,u.owner,u.loc,u.path[u.segIdx+1]))break;
  }
  return {usedDays:budgetDays-remaining,combatBoundary};
}
/** Daily production adapter. Peaceful routes conserve unused fractional travel time.
 * Hostile arrivals still stop at the existing daily combat boundary.
 */
/** Partial-day movement; keep an arrival at a combat boundary stationary
 * until the daily battle/occupation phase. IDs persist through save/load. */
export function tickSubdayMovement(w:WorldState,budgetDays:number,dayTick:number):void{
  const arrived=new Set(w.subdayBoundary??[]),travelled=new Set(w.subdayTravelled??[]);
  for(const u of w.units){
    if(u.destroyed||arrived.has(u.id))continue;
    const before=u.loc;
    const result=advanceMovementSlice(w,u,budgetDays,dayTick);
    if(result.usedDays>0||u.loc!==before)travelled.add(u.id);
    if(result.combatBoundary&&u.loc!==before){arrived.add(u.id);travelled.add(u.id);}
  }
  w.subdayTravelled=[...travelled].sort((a,b)=>a-b);
  w.subdayBoundary=[...arrived].sort((a,b)=>a-b);
}
export function tickMovement(w:WorldState):void{
  const hour=w.hourOfDay??0;
  if(hour>0)tickSubdayMovement(w,(24-hour)/24,w.tick);
  else for(const u of w.units)advanceMovementSlice(w,u,1);
}

/** Append a peaceful waypoint without replacing an existing committed segment. */
export function planTravelWaypoint(w:WorldState,u:Unit,target:number):MovementEdit|null{
  if(u.seaTransit)return null;
  if(!Number.isInteger(target)||target<0||target>=w.prov.count)return null;
  if(u.path.length===0)return planMovementEdit(w,u,target);
  if(u.segIdx<0||u.segIdx>=u.path.length-1||u.path[u.segIdx]!==u.loc||!Number.isFinite(u.segDays)||u.segDays<=0)return null;
  const remaining=u.path.slice(u.segIdx);
  // Never extend an attack route or route whose transit rights were lost.
  if(remaining.some(p=>!canEnterProvince(w,p,u.owner,false)))return null;
  const end=remaining[remaining.length-1];
  const suffix=findPath(w,end,target,u.owner,false);
  if(!suffix)return null;
  const path=[...remaining,...suffix.slice(1)];
  // Bound adversarial looping routes without restricting ordinary simple paths.
  if(path.length>Math.max(256,w.prov.count*4))return null;
  return {path,segIdx:0,segProgress:u.segProgress,segDays:u.segDays};
}

/** A route edit preserves an already-started segment. No new persistent state is needed. */
export interface MovementEdit {
  path: number[];
  segIdx: number;
  segProgress: number;
  segDays: number;
}
export function planMovementEdit(w: WorldState,u: Unit,target: number|null): MovementEdit|null {
  if(u.seaTransit)return null;
  const started=u.path.length>0&&u.segProgress>0&&u.segIdx<u.path.length-1;
  const from=started?u.path[u.segIdx+1]:u.loc;
  if (target===null) {
    return started?{path:[u.loc,from],segIdx:0,segProgress:u.segProgress,segDays:u.segDays}:{path:[],segIdx:0,segProgress:0,segDays:0};
  }
  // Redirect is peaceful travel only. A started hostile approach must first finish or be blocked by access rules.
  if (atWar(w,u.owner,w.prov.controller[from])||atWar(w,u.owner,w.prov.controller[target])) return null;
  const suffix=findPath(w,from,target,u.owner,false);
  if(!suffix)return null;
  if(started)return {path:[u.loc,...suffix],segIdx:0,segProgress:u.segProgress,segDays:u.segDays};
  if(suffix.length===1)return {path:[],segIdx:0,segProgress:0,segDays:0};
  return {path:suffix,segIdx:0,segProgress:0,segDays:segmentDays(w,suffix[0],suffix[1],u)};
}
