import {describe,it,expect} from 'vitest';
import {roundLegacyPersonnel,planPopCutover,type LegacyPersonnel} from '../../src/engine/core/popCutover';
import {assertPersonnelReservations} from '../../src/engine/core/popPersonnel';
import type {ProvinceDemographicSeed} from '../../src/engine/core/popCohorts';
const seeds:ProvinceDemographicSeed[]=[
  {provinceId:'P1',citizenshipId:'A',population:100,ageWeights:[2500,6000,1500],literacyBand:'basic'},
  {provinceId:'P2',citizenshipId:'A',population:100,ageWeights:[2500,6000,1500],literacyBand:'basic'},
];
const rights=[{provinceId:'P1',ownerId:'A',controllerId:'B'},{provinceId:'P2',ownerId:'A',controllerId:'A'}];
const entry=(id:string,amount:number,kind:'unit'|'pool'|'training'='unit',countryId='A'):LegacyPersonnel=>({countryId,assignment:{kind,id},amount});
describe('POP cutover preview',()=>{
  it('rounds national totals once, using exact binary remainders and stable ties',()=>{
    const input=[entry('B',10.5),entry('A',10.5),entry('T',5,'training'),entry('P',0.25,'pool'),entry('C',0.25,'unit','B')];
    const out=roundLegacyPersonnel(input);
    expect(out.filter(x=>x.countryId==='A').reduce((s,x)=>s+x.count,0)).toBe(26);
    expect(out.find(x=>x.assignment.id==='A')?.count).toBe(11);
    expect(out.find(x=>x.assignment.id==='B')?.count).toBe(10);
    expect(out.find(x=>x.countryId==='B')?.count).toBe(0);
    expect(out.every(x=>x.adjustment===x.count-x.amount)).toBe(true);
    expect(roundLegacyPersonnel([...input].reverse())).toEqual(out);
    expect(roundLegacyPersonnel([entry('a',0.5-Number.EPSILON/2),entry('b',Number.MIN_VALUE)]).reduce((s,x)=>s+x.count,0)).toBe(0);
    expect(roundLegacyPersonnel([entry('a',0.5)]).map(x=>x.count)).toEqual([1]);
  });
  it('reserves controlled adults for pool first and permits existing troops from occupied origins',()=>{
    const input=[entry('U',75.6),entry('T',10,'training'),entry('P',30.4,'pool')];
    const result=planPopCutover(seeds,rights,['A','B'],input);
    expect(result.projection.total).toBe(200);
    expect(result.projection.provinces.map(p=>p.residents)).toEqual([100,100]);
    expect(result.projection.countries[0].mobilizedCitizens).toBe(116);
    expect(result.reservations.filter(r=>r.assignment.kind==='pool').map(r=>[r.cohort.provinceId,r.count])).toEqual([['P2',30]]);
    expect(result.reservations.filter(r=>r.assignment.kind==='unit').reduce((s,r)=>s+r.count,0)).toBe(76);
    assertPersonnelReservations(result.cohorts,result.reservations);
    expect(planPopCutover([...seeds].reverse(),[...rights].reverse(),['B','A'],[...input].reverse())).toEqual(result);
  });
  it('validates zero-population seed references and reports zero-person units',()=>{
    const empty:ProvinceDemographicSeed={...seeds[0],provinceId:'P3',population:0};
    const extraRights=[...rights,{provinceId:'P3',ownerId:'A',controllerId:'A'}];
    expect(()=>planPopCutover([...seeds,empty],rights,['A','B'],[])).toThrow('unknown seed province');
    expect(()=>planPopCutover([...seeds,{...empty,citizenshipId:'Z'}],extraRights,['A','B'],[])).toThrow('unknown seed citizenship');
    const input=[entry('Z',0.1),entry('A',0.2),entry('P',0.2,'pool'),entry('T',5,'training')];
    const result=planPopCutover([...seeds,empty],extraRights,['A','B'],input);
    expect(result.zeroUnitAssignments).toEqual([{countryId:'A',unitId:'A',legacyAmount:0.2},{countryId:'A',unitId:'Z',legacyAmount:0.1}]);
    // Pool and unit tie breaks are canonical: pool sorts before unit.
    expect(result.rounding.find(r=>r.assignment.id==='P')?.count).toBe(1);
    expect(result.projection.provinces.find(p=>p.provinceId==='P3')?.residents).toBe(0);
    expect(planPopCutover([...seeds,empty].reverse(),[...extraRights].reverse(),['B','A'],[...input].reverse())).toEqual(result);
  });
  it('fails closed on insufficient population and invalid inputs without mutating seeds',()=>{
    const snapshot=structuredClone(seeds);
    expect(()=>planPopCutover(seeds,rights,['A','B'],[entry('P',61,'pool')])).toThrow('insufficient adult population');
    expect(()=>planPopCutover(seeds,rights,['A','B'],[entry('U',121)])).toThrow('insufficient adult population');
    expect(()=>planPopCutover(seeds,rights,['A','B'],[entry('X',1,'unit','Z')])).toThrow('unknown legacy personnel country');
    expect(()=>planPopCutover(seeds.slice(0,1),rights,['A','B'],[])).toThrow('missing province');
    expect(()=>roundLegacyPersonnel([entry('U',1),entry('U',2)])).toThrow('duplicate');
    expect(()=>roundLegacyPersonnel([entry('U',NaN)])).toThrow('invalid');
    expect(()=>roundLegacyPersonnel([entry('U',Number.MAX_SAFE_INTEGER),entry('V',1)])).toThrow('overflow');
    expect(seeds).toEqual(snapshot);
  });
});
