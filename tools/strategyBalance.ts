// Reference-model balance diagnostics. Not the live WorldState engine.
import {strategyFixture} from '../tests/helpers/strategyFixture';
import {assertStrategyState,populationSize,type StrategyState} from '../src/engine/strategy/model';
import {runStrategyTick} from '../src/engine/strategy/tick';
import {strategyHash} from '../src/engine/strategy/save';
import {conscript,researchPerDay} from '../src/engine/strategy/rules';

type CaseName='baseline'|'mobilization'|'bombing'|'steel-shortage'|'no-researchers';
const cases:CaseName[]=['baseline','mobilization','bombing','steel-shortage','no-researchers'];
const cash=(w:StrategyState)=>w.nations.reduce((s,n)=>s+n.cash+n.householdCash,0);
const pop=(w:StrategyState)=>w.nations.reduce((s,n)=>s+populationSize(n.population),0);
const lots=(w:StrategyState)=>w.lots.reduce((s,l)=>s+l.quantity,0);
function setup(kind:CaseName):StrategyState {
  const w=strategyFixture();
  // Remove initial occupation so shocks are measured against an otherwise
  // identical peaceful reference. Resource deposits remain finite.
  w.occupations=[];
  const n=w.nations[0];
  if(kind==='mobilization')n.population=conscript(n.population,60);
  if(kind==='steel-shortage')w.regions[0].resources.steel=30;
  if(kind==='no-researchers'){
    n.population.unemployed+=n.population.researchers;
    n.population.researchers=0;
  }
  return w;
}
export function runBalanceCase(kind:CaseName,days:number){
  if(!Number.isSafeInteger(days)||days<1||days>3650)throw new RangeError('days must be 1..3650');
  let w=setup(kind);
  const initialCash=cash(w),initialPop=pop(w),initialLots=lots(w);
  const initialWorkers=w.nations[0].population.workers;
  let produced=0,losses=0,casualties=0,zeroProductionDays=0;
  const checkpoints=[];
  for(let day=1;day<=days;day++){
    const priorHash=strategyHash(w);
    const r=runStrategyTick(w,kind==='bombing'&&day===10?[{factoryId:2,damage:.5}]:[]);
    if(strategyHash(w)!==priorHash)throw new Error('reference input mutated');
    w=r.next;assertStrategyState(w);
    const today=r.production.reduce((s,p)=>s+p.quantity,0);
    produced+=today;losses+=r.reports.equipmentLoss;casualties+=r.reports.casualties;
    if(today===0)zeroProductionDays++;
    if(Math.abs(cash(w)-initialCash)>1e-7||pop(w)!==initialPop-casualties||
       lots(w)!==initialLots+produced-losses)throw new Error('reference conservation violation '+kind+' day '+day);
    if(day===1||day===10||day===11||day%30===0||day===days){
      checkpoints.push({day,produced,today,steel:w.regions[0].resources.steel,
        price:w.quotes[0].price,cash:w.nations[0].cash,research:w.research[0].progress,
        workers:w.nations[0].population.workers,damage:w.factories.find(f=>f.id===2)!.damage});
    }
  }
  return {kind,days,initialWorkers,produced,zeroProductionDays,casualties,losses,
    finalResearch:w.research[0].progress,finalCash:w.nations[0].cash,finalSteel:w.regions[0].resources.steel,
    hash:strategyHash(w),checkpoints};
}
export function runStrategyBalance(days:number){
  const results=cases.map(kind=>{
    const a=runBalanceCase(kind,days),b=runBalanceCase(kind,days);
    if(JSON.stringify(a)!==JSON.stringify(b))throw new Error('reference replay mismatch '+kind);
    return a;
  });
  const baseline=results[0],mobilization=results[1],bombing=results[2],shortage=results[3],zero=results[4];
  if(zero.finalResearch!==0||mobilization.produced>baseline.produced||
    bombing.produced>baseline.produced||shortage.produced>baseline.produced)
    throw new Error('reference directional balance violation');
  // Cumulative output can converge after all finite steel is exhausted.
  // Verify the early shock rather than treating that convergence as no impact.
  const at=(r:typeof baseline,day:number)=>r.checkpoints.find(p=>p.day===day);
  if(at(mobilization,1)!.today>=at(baseline,1)!.today)
    throw new Error('mobilization did not reduce initial output');
  if(days>=11&&(at(bombing,10)!.today!==at(baseline,10)!.today||
    at(bombing,11)!.today>=at(baseline,11)!.today))
    throw new Error('bombing timing regression');
  const n=strategyFixture().nations[0];
  const rpSensitivity=[0,1,10,100,1000].map(researchers=>({researchers,
    rp:researchPerDay({...n,population:{...n.population,researchers}},.8)}));
  return {kind:'strategy-reference-balance-v1',days,limitations:[
    'synthetic two-nation fixture; not live WorldState or historical data',
    'finite starting steel, no extraction or real shipment/finance feedback',
    'researcher sensitivity changes only one input; no claim of country balance',
    'same fixed seed and inputs replayed; not multi-seed AI self-play',
  ],rpSensitivity,results};
}
