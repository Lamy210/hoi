// Transitional aggregate workforce allocation. No independent population stock.
import type {WorldState} from '../core/state';
import {manpowerBudgets} from './population';

export const LABOR_RULES=Object.freeze({
  workersPerFactory:10000, workersPerConstruction:5000,
  baseRPPerResearcher:0.003, serviceShare:0.9,
});
export interface LaborBudget {
  available:number;
  industryDemand:number; industry:number;
  researchDemand:number; researchers:number;
  constructionDemand:number; construction:number; staffedProjects:number[];
  serviceDemand:number; services:number; unallocated:number;
  industryFill:number; researchFill:number;
}

/** Nonnegative whole-person reservations, in fixed priority order.
 * Standing industrial/research capacity first, then construction by ID,
 * then composite service sector (not a disaggregated agriculture model).
 */
export function laborBudgets(w:WorldState):LaborBudget[]{
  const manpower=manpowerBudgets(w);
  const projects=Array.from({length:w.countries.count},()=>[] as number[]);
  for(const p of w.constructionQueue){
    if(w.countries.alive[p.country]&&w.prov.controller[p.prov]===p.country&&w.prov.owner[p.prov]===p.country&&p.daysProgress<p.daysTotal)
      projects[p.country].push(p.id);
  }
  return manpower.map((m,c)=>{
    const available=Math.floor(m.civilianWorkforceEstimate);
    let left=available;
    const take=(demand:number)=>{const n=Math.min(left,demand);left-=n;return n;};
    const alive=w.countries.alive[c];
    const industryDemand=alive?Math.ceil(w.countries.milFactories[c]*LABOR_RULES.workersPerFactory):0;
    const researchBase=alive?Math.max(0,w.gdp[c]/100000+w.countries.milFactories[c]*0.02):0;
    const researchDemand=Math.ceil(researchBase/LABOR_RULES.baseRPPerResearcher);
    const industry=take(industryDemand),researchers=take(researchDemand);
    const ids=projects[c].sort((a,b)=>a-b);
    const staffedProjects=ids.slice(0,Math.floor(left/LABOR_RULES.workersPerConstruction));
    const construction=take(staffedProjects.length*LABOR_RULES.workersPerConstruction);
    const serviceDemand=Math.floor(available*LABOR_RULES.serviceShare);
    const services=take(serviceDemand);
    return {available,industryDemand,industry,researchDemand,researchers,
      constructionDemand:ids.length*LABOR_RULES.workersPerConstruction,construction,staffedProjects,
      serviceDemand,services,unallocated:left,
      industryFill:industryDemand>0?industry/industryDemand:1,
      researchFill:researchBase>0?Math.min(1,researchers*LABOR_RULES.baseRPPerResearcher/researchBase):1};
  });
}

/** All daily consumers share the same start-of-day allocation. Outside that
 * scope (UI, isolated system tests) use a fresh estimate, never a stale cache.
 */
export function laborBudget(w:WorldState,c:number):LaborBudget{
  return (w.runtime.dailyLabor??laborBudgets(w))[c];
}
// Revalidate physical demand against the frozen staffing count. GDP or factory
// changes inside a day must not grant unreserved staffing.
export function industryStaffingFactor(w:WorldState,c:number):number {
  const demand=w.countries.milFactories[c]*LABOR_RULES.workersPerFactory;
  return demand>0?Math.min(1,laborBudget(w,c).industry/demand):1;
}
export function staffedResearchBase(w:WorldState,c:number,base:number):number {
  return Math.min(base,laborBudget(w,c).researchers*LABOR_RULES.baseRPPerResearcher);
}
export function withDailyLabor(w:WorldState,run:()=>void):void{
  if(w.runtime.dailyLabor)throw new Error('nested daily labor scope');
  w.runtime.dailyLabor=laborBudgets(w);
  try{run();}finally{delete w.runtime.dailyLabor;}
}
