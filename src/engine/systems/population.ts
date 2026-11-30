// 人口と未配備人力の補充はこのシステムで一元管理する。
// 州人口は整数正本。人力・個別兵員は既存連続量を維持する。
import type { WorldState } from '../core/state';
import { registerSystem } from '../core/scheduler';
import { trainingSpec } from '../military/customTemplates';
import { LAW_DEFS } from './politics';
import { netPopulationChange, reconcileOwnedPopulation } from '../core/populationLedger';

export const WORKFORCE_RATE = 0.55;
export const MOBILIZATION_RATES = LAW_DEFS.conscription.map(law=>law.mobilization);
export const MANPOWER_RATE_MONTHLY = 0.0005;

export interface ManpowerBudget {
  ownedPopulation:number;
  recruitablePopulation:number;
  deployed:number;
  training:number;
  mobilizationLimit:number;
  freeLimit:number;
  civilianWorkforceEstimate:number;
}

/** 法的所有かつ実効支配する人口からのみ新規動員できる。
 * 配備・予約・未配備poolは既存正本の読み取り集計であり新規台帳ではない。 */
export function manpowerBudgets(w:WorldState):ManpowerBudget[]{
  const rows=Array.from({length:w.countries.count},():ManpowerBudget=>({
    ownedPopulation:0,recruitablePopulation:0,deployed:0,training:0,
    mobilizationLimit:0,freeLimit:0,civilianWorkforceEstimate:0,
  }));
  for(let p=0;p<w.prov.count;p++){
    const owner=w.prov.owner[p],row=rows[owner];
    if(!row)continue;
    row.ownedPopulation+=w.prov.population[p];
    if(w.prov.controller[p]===owner)row.recruitablePopulation+=w.prov.population[p];
  }
  for(const u of w.units)if(!u.destroyed&&rows[u.owner])rows[u.owner].deployed+=u.manpower;
  for(const o of w.trainingQueue){
    if(o.status==='queued'||!rows[o.country])continue;
    const spec=trainingSpec(w,o);
    if(!spec)throw new RangeError('invalid training manpower reservation');
    rows[o.country].training+=spec.manpower;
  }
  for(let c=0;c<rows.length;c++){
    const r=rows[c];
    r.mobilizationLimit=w.countries.alive[c]?r.recruitablePopulation*MOBILIZATION_RATES[w.laws[c].conscription]:0;
    r.freeLimit=Math.max(0,r.mobilizationLimit-r.deployed-r.training);
    // 集約民間労働力の推定。工業・研究・建設の配分入力（税収は未接続）。
    r.civilianWorkforceEstimate=w.countries.alive[c]?Math.max(0,
      r.recruitablePopulation*WORKFORCE_RATE-r.deployed-r.training-w.countries.manpowerPool[c]):0;
  }
  return rows;
}

/** 法律上の総動員上限。未配備の利用可能量はfreeLimit/manpowerPool。 */
export function conscriptionPool(w:WorldState,c:number):number {
  let home=0;
  for(let p=0;p<w.prov.count;p++)
    if(w.prov.owner[p]===c&&w.prov.controller[p]===c)home+=w.prov.population[p];
  return w.countries.alive[c]?home*MOBILIZATION_RATES[w.laws[c].conscription]:0;
}

/** 日次の唯一の自然補充処理。超過時は未配備人力のみを縮小する。
 * 配備部隊と訓練予約は法変更や占領だけで消滅させない。 */
export function replenishManpower(w:WorldState,budgets=manpowerBudgets(w)):void{
  for(let c=0;c<w.countries.count;c++){
    if(!w.countries.alive[c]){w.countries.manpowerPool[c]=0;continue;}
    const r=budgets[c];
    const growth=r.recruitablePopulation*MANPOWER_RATE_MONTHLY/w.daysPerMonth;
    w.countries.manpowerPool[c]=Math.max(0,Math.min(r.freeLimit,w.countries.manpowerPool[c]+growth));
  }
}

/** Reconcile availability; never delete deployed/reserved personnel. */
/** Read-only spending ceiling. The existing pool is a mobilized aggregate,
 * but under the transitional rules any excess over freeLimit is unavailable.
 * No new personnel are created by a query or a rejected command. */
export function spendableManpower(w:WorldState,c:number):number {
  if(!w.countries.alive[c])return 0;
  return Math.max(0,Math.min(w.countries.manpowerPool[c],manpowerBudgets(w)[c].freeLimit));
}
export function capCountryManpower(w:WorldState,c:number):void{
  w.countries.manpowerPool[c]=spendableManpower(w,c);
}
export function capManpowerPools(w:WorldState,budgets=manpowerBudgets(w)):void {
  for(let c=0;c<budgets.length;c++)
    w.countries.manpowerPool[c]=Math.max(0,Math.min(budgets[c].freeLimit,w.countries.manpowerPool[c]));
}

export function tickPopulation(w:WorldState):void{
  const atWar=new Set<number>();
  for(const war of w.wars)if(war.status!=='ended'){atWar.add(war.aggressor);atWar.add(war.defender);}
  const growth=w.countries.alive.map((alive,c)=>alive?
    0.0001+(w.livingStandard[c]-0.5)*0.0002-(atWar.has(c)?0.0001:0):0);
  for(let p=0;p<w.prov.count;p++){
    const c=w.prov.owner[p];
    if(w.prov.controller[p]===c&&w.countries.alive[c])
      w.prov.population[p]+=netPopulationChange(w.prov.population[p],growth[c],w.seed,w.tick,w.prov.id[p]);
  }
  reconcileOwnedPopulation(w);
  replenishManpower(w);
}

export function registerPopulationSystem():void{
  registerSystem({name:'population',cadence:'daily',fn:tickPopulation});
}
