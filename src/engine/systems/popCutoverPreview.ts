// Live-world read-only adapter. Explicit synthetic demographic seeds are
// required; no implicit conversion of existing saves or historical origins.
import type {WorldState} from '../core/state';
import type {ProvinceDemographicSeed} from '../core/popCohorts';
import {planPopCutover,type LegacyPersonnel} from '../core/popCutover';
import {trainingSpec} from '../military/customTemplates';
import {assertPopulationIntegrity} from '../core/populationLedger';

export function previewPopCutover(w:WorldState,seeds:readonly ProvinceDemographicSeed[]){
  assertPopulationIntegrity(w);
  const indexes=new Map(w.prov.id.map((id,i)=>[id,i]));
  if(seeds.length!==w.prov.count||seeds.some(s=>{
    const i=indexes.get(s.provinceId);
    return i===undefined||s.population!==w.prov.population[i];
  }))throw new RangeError('demographic seed does not match live province population');
  const legacy:LegacyPersonnel[]=[];
  const country=(c:number)=>{
    const id=w.countries.id[c];
    if(id===undefined)throw new RangeError('unknown legacy country');
    return id;
  };
  for(let c=0;c<w.countries.count;c++)legacy.push({countryId:country(c),assignment:{kind:'pool',id:country(c)},amount:w.countries.manpowerPool[c]});
  const assignmentIds=new Set<number>();
  for(const u of w.units)if(!u.destroyed){
    if(!Number.isSafeInteger(u.id)||u.id<0||!Number.isSafeInteger(u.maxManpower)||u.manpower>u.maxManpower)
      throw new RangeError('invalid legacy unit capacity');
    if(assignmentIds.has(u.id))throw new RangeError('duplicate legacy unit/order ID');
    assignmentIds.add(u.id);
    legacy.push({countryId:country(u.owner),assignment:{kind:'unit',id:String(u.id)},amount:u.manpower});
  }
  for(const o of w.trainingQueue)if(o.status!=='queued'){
    const t=trainingSpec(w,o);
    if(!t||!Number.isSafeInteger(o.id)||o.id<0||!Number.isSafeInteger(t.manpower))throw new RangeError('invalid legacy training reservation');
    if(assignmentIds.has(o.id))throw new RangeError('duplicate legacy unit/order ID');
    assignmentIds.add(o.id);
    legacy.push({countryId:country(o.country),assignment:{kind:'training',id:String(o.id)},amount:t.manpower});
  }
  return planPopCutover(seeds,w.prov.id.map((provinceId,p)=>({provinceId,ownerId:country(w.prov.owner[p]),controllerId:country(w.prov.controller[p])})),w.countries.id,legacy);
}
