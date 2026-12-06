// Abstract finite port-based transport pool. This is NOT an owned ship fleet or naval combat.
import {atWar,type Unit,type WorldState} from '../core/state';
import {navalModel} from './models';
import type {PackPort,PackNavEdge} from '../scenario/types';
export const LANDING_ORG_COST=15;
const EMBARK_DISEMBARK_HOURS=12,MIN_SAIL_HOURS=6,HOURS_PER_ROUTE_COST=6;
const SLOTS_PER_MANPOWER=1000;
export interface SeaTransit {origin:number;target:number;slots:number;durationHours:number;zones:string[];landing:boolean}
export interface SeaTransferPlan {reason:string|null;units:{unitId:number;transit:SeaTransit}[]}
const portAt=(w:WorldState,p:number):PackPort|undefined=>w.runtime.maritime?.ports.find(x=>x.provinceId===w.prov.id[p]);
function capacity(p:PackPort):number {
  return Math.min(p.capacity,p.dockyardSlots*(navalModel('convoy-basic')?.transportCapacity??0));
}
const reserved=(w:WorldState,p:number)=>w.units.reduce((n,u)=>n+(!u.destroyed&&u.seaTransit&&(u.seaTransit.origin===p||u.seaTransit.target===p)?u.seaTransit.slots:0),0);
function edgeOpen(w:WorldState,e:PackNavEdge,owner:number):boolean{
  if(!e.gateId)return true;
  const gate=w.runtime.maritime?.gates.find(g=>g.id===e.gateId);
  return !!gate&&gate.landProvinceIds.every(id=>w.prov.controller[w.prov.id.indexOf(id)]===owner);
}
function seaRoute(w:WorldState,a:string,b:string,owner:number):{zones:string[];cost:number}|null{
  const cat=w.runtime.maritime;if(!cat)return null;
  const unvisited=new Set(cat.seaZones.map(z=>z.id)),dist=new Map<string,number>([[a,0]]),prev=new Map<string,string>();
  if(!unvisited.has(a)||!unvisited.has(b))return null;
  const edges=[...cat.navEdges].sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
  while(unvisited.size){
    const here=[...unvisited].sort((x,y)=>(dist.get(x)??Infinity)-(dist.get(y)??Infinity)||(x<y?-1:x>y?1:0))[0];
    const cost=dist.get(here);if(cost===undefined)return null;
    unvisited.delete(here);
    if(here===b){
      const zones=[b];while(zones[0]!==a){const p=prev.get(zones[0]);if(!p)return null;zones.unshift(p);}
      return {zones,cost};
    }
    for(const e of edges){
      const next=e.a===here?e.b:e.b===here?e.a:null;
      if(!next||!unvisited.has(next)||!edgeOpen(w,e,owner))continue;
      const n=cost+e.cost;if(n<(dist.get(next)??Infinity)){dist.set(next,n);prev.set(next,here);}
    }
  }
  return null;
}
function routeCost(w:WorldState,zones:readonly string[],owner?:number):number|null{
  if(!Array.isArray(zones)||!zones.length||new Set(zones).size!==zones.length||!zones.every(z=>w.runtime.maritime?.seaZones.some(x=>x.id===z)))return null;
  let cost=0;
  for(let j=1;j<zones.length;j++){
    const edge=w.runtime.maritime?.navEdges.find(e=>(e.a===zones[j-1]&&e.b===zones[j])||(e.b===zones[j-1]&&e.a===zones[j]));
    if(!edge||(owner!==undefined&&!edgeOpen(w,edge,owner)))return null;
    cost+=edge.cost;
  }
  return cost;
}
const duration=(cost:number)=>EMBARK_DISEMBARK_HOURS+Math.max(MIN_SAIL_HOURS,Math.ceil(cost*HOURS_PER_ROUTE_COST));
const slotsFor=(u:Unit)=>Math.max(1,Math.ceil(u.maxManpower/SLOTS_PER_MANPOWER));
/** Atomic group plan. Destination is a catalogued own port or a port controlled by an enemy at war. */
export function planSeaTransfer(w:WorldState,ids:unknown,target:unknown):SeaTransferPlan{
  const fail=(reason:string):SeaTransferPlan=>({reason,units:[]});
  if(!Array.isArray(ids)||!ids.length||ids.length>256||!ids.every(Number.isSafeInteger)||new Set(ids).size!==ids.length)return fail('badParams');
  if(typeof target!=='number'||!Number.isInteger(target)||target<0||target>=w.prov.count)return fail('badTarget');
  const owner=w.playerCountry,dest=portAt(w,target);
  if(!dest)return fail('noPort');
  const landing=atWar(w,owner,w.prov.controller[target]);
  if(w.prov.controller[target]!==owner&&!landing)return fail('noPortAccess');
  const entries:SeaTransferPlan['units']=[],newReserved=new Map<number,number>();
  for(const id of [...ids].sort((a,b)=>a-b)){
    const u=w.units.find(x=>x.id===id&&!x.destroyed&&x.owner===owner);
    if(!u)return fail('notYourUnit');
    if(u.path.length||u.encircled||u.seaTransit||w.runtime.activeBattles.has(u.loc)||w.subdayBoundary?.includes(u.id))return fail('unitBusy');
    if(u.loc===target)return fail('alreadyAtTarget');
    const from=portAt(w,u.loc);
    if(!from||w.prov.controller[u.loc]!==owner)return fail('noPortAccess');
    const route=seaRoute(w,from.zoneId,dest.zoneId,owner);
    if(!route)return fail('noSeaRoute');
    const slots=slotsFor(u);
    for(const [province,port] of [[u.loc,from],[target,dest]] as const){
      const amount=(newReserved.get(province)??0)+slots;
      if(reserved(w,province)+amount>capacity(port))return fail('noTransportCapacity');
      newReserved.set(province,amount);
    }
    entries.push({unitId:id,transit:{origin:u.loc,target,slots,durationHours:duration(route.cost),zones:route.zones,landing}});
  }
  return {reason:null,units:entries};
}
function validTransit(w:WorldState,u:Unit):boolean{
  const t=u.seaTransit;
  if(!t||typeof t!=='object'||!Number.isInteger(t.origin)||!Number.isInteger(t.target)||t.origin!==u.loc||t.target===t.origin||t.target<0||t.target>=w.prov.count||t.origin<0||t.origin>=w.prov.count||!Number.isSafeInteger(t.slots)||t.slots!==slotsFor(u)||typeof t.landing!=='boolean'||u.travelMode!==undefined||u.travelSpeedCap!==undefined||u.departureTick!==undefined||u.withdrawalTarget!==undefined)return false;
  const from=portAt(w,t.origin),to=portAt(w,t.target);
  if(!from||!to||!Array.isArray(t.zones)||t.zones[0]!==from.zoneId||t.zones.at(-1)!==to.zoneId)return false;
  const cost=routeCost(w,t.zones);
  return cost!==null&&Number.isSafeInteger(t.durationHours)&&t.durationHours===duration(cost)&&Array.isArray(u.path)&&u.path.length===2&&u.path[0]===t.origin&&u.path[1]===t.target&&u.segIdx===0&&u.segDays===t.durationHours/24&&Number.isFinite(u.segProgress)&&u.segProgress>=0&&u.segProgress<u.segDays;
}
export function validateSeaTransitStores(w:WorldState):string[]{
  const errors:string[]=[],ports=new Set<number>();
  for(const u of w.units)if(u.seaTransit!==undefined){
    if(!validTransit(w,u)){errors.push('invalid sea transit: '+u.id);continue;}
    ports.add(u.seaTransit.origin);ports.add(u.seaTransit.target);
  }
  for(const p of ports)if(reserved(w,p)>capacity(portAt(w,p)!))errors.push('overbooked sea transfer port: '+p);
  return errors;
}
function clear(u:Unit):void{delete u.seaTransit;u.path=[];u.segIdx=0;u.segProgress=0;u.segDays=0;}
/** One committed sea segment, with preparation/embark and disembark included in the time budget.
 * Confirmed land location stays at embarkation until arrival. Loss of permission aborts
 * at that confirmed port; no artificial success or landing in a neutral country. */
export function advanceSeaTransit(w:WorldState,u:Unit,budgetDays:number):{usedDays:number;combatBoundary:boolean}{
  const t=u.seaTransit!;
  if(!validTransit(w,u))throw new Error('invalid committed sea transport');
  const ctrl=w.prov.controller[t.target];
  if(u.destroyed||u.encircled||w.prov.controller[t.origin]!==u.owner||!(ctrl===u.owner||(t.landing&&atWar(w,u.owner,ctrl)))||routeCost(w,t.zones,u.owner)===null){
    clear(u);return {usedDays:0,combatBoundary:false};
  }
  const remaining=u.segDays-u.segProgress,used=Math.min(budgetDays,remaining);
  if(remaining>budgetDays+1e-10){u.segProgress+=used;return {usedDays:used,combatBoundary:false};}
  u.loc=t.target;clear(u);
  return {usedDays:used,combatBoundary:true};
}
