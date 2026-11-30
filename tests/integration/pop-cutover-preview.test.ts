import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {previewPopCutover} from '../../src/engine/systems/popCutoverPreview';
import {applyCommands} from '../../src/engine/core/command';
import {assertPersonnelReservations} from '../../src/engine/core/popPersonnel';
import {hashWorld} from '../../src/engine/core/hash';
import type {ProvinceDemographicSeed} from '../../src/engine/core/popCohorts';

describe('live WorldState POP migration preview',()=>{
  it('reads live units, pool and reserved training without mutating world or counting queued orders',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry,p=w.countries.capital[c];
    const seeds:ProvinceDemographicSeed[]=w.prov.id.map((provinceId,i)=>({provinceId,citizenshipId:w.countries.id[w.prov.owner[i]],population:w.prov.population[i],ageWeights:[2500,6000,1500],literacyBand:'basic'}));
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'startTraining',p:{province:p,templateId:'light-v1'}},{issuer:'player',seq:2,type:'enqueueTraining',p:{province:p,templateId:'light-v1',priority:5,autoDeploy:false}}]).every(x=>x.ok)).toBe(true);
    const u=w.units.find(u=>u.owner===c&&!u.destroyed)!;
    u.manpower-=0.4;
    const before=hashWorld(w),saved=e.serialize();
    const result=previewPopCutover(w,seeds);
    expect(result.projection.total).toBe(w.prov.population.reduce((s,n)=>s+n,0));
    expect(result.rounding.filter(x=>x.assignment.kind==='training').map(x=>x.amount)).toEqual([5000]);
    expect(result.rounding.find(x=>x.assignment.kind==='unit'&&x.assignment.id===String(u.id))?.amount).toBe(u.manpower);
    expect(result.rounding.find(x=>x.assignment.kind==='pool'&&x.countryId===w.countries.id[c])?.amount).toBe(w.countries.manpowerPool[c]);
    assertPersonnelReservations(result.cohorts,result.reservations);
    expect(hashWorld(w)).toBe(before);expect(e.serialize()).toEqual(saved);
    expect(previewPopCutover(w,[...seeds].reverse())).toEqual(result);
    w.units.push({...u,owner:(c+1)%w.countries.count});
    expect(()=>previewPopCutover(w,seeds)).toThrow('duplicate legacy unit/order ID');
    w.units.pop();
    expect(()=>previewPopCutover(w,seeds.map((s,i)=>i===0?{...s,population:s.population+1}:s))).toThrow('does not match');
  });
});
