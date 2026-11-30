import {describe,it,expect} from 'vitest';
import {initializeCivilianCohorts,projectCohorts,adultMobilizationCap,applyDemographicBatch,type ProvinceDemographicSeed,type PopCohort,type CohortKey} from '../../src/engine/core/popCohorts';
const seeds:ProvinceDemographicSeed[]=[
  {provinceId:'P1',citizenshipId:'A',population:100,ageWeights:[2500,6000,1500],literacyBand:'basic'},
  {provinceId:'P2',citizenshipId:'B',population:101,ageWeights:[2500,6000,1500],literacyBand:'basic'},
];
const rights=[{provinceId:'P1',ownerId:'A',controllerId:'A'},{provinceId:'P2',ownerId:'B',controllerId:'B'}];
const ids=['A','B','C'];
describe('POP initialization and distinct projections',()=>{
  it('initializes exact civilian cohorts in canonical order with no implicit age profile',()=>{
    const rows=initializeCivilianCohorts(seeds),p=projectCohorts(rows,rights,ids);
    expect(p.total).toBe(201);
    expect(p.provinces).toEqual([{provinceId:'P1',residents:100,ages:{'0-14':25,'15-64':60,'65+':15}},
      {provinceId:'P2',residents:101,ages:{'0-14':25,'15-64':61,'65+':15}}]);
    expect(rows.every(x=>x.status==='civilian'&&x.occupation==='unemployed')).toBe(true);
    expect(initializeCivilianCohorts([...seeds].reverse())).toEqual(rows);
    expect(projectCohorts([...rows].reverse(),[...rights].reverse(),[...ids].reverse())).toEqual(p);
    expect(p.countries[2]).toMatchObject({countryId:'C',citizens:0,ownedResidents:0,controlledResidents:0,controlledCitizenAdults:0});
  });
  it('keeps citizenship independent from occupation and cession',()=>{
    const rows=initializeCivilianCohorts(seeds);
    const occupied=projectCohorts(rows,[rights[0],{...rights[1],controllerId:'A'}],ids);
    expect(occupied.countries[0]).toMatchObject({citizens:100,ownedResidents:100,controlledResidents:201,controlledCitizenAdults:60,eligibleCivilianAdults:60});
    expect(occupied.countries[1]).toMatchObject({citizens:101,ownedResidents:101,controlledResidents:0,controlledCitizenAdults:0,eligibleCivilianAdults:0});
    const ceded=projectCohorts(rows,[rights[0],{...rights[1],ownerId:'A',controllerId:'A'}],ids);
    expect(ceded.countries[0]).toMatchObject({citizens:100,ownedResidents:201,controlledResidents:201});
    expect(ceded.countries[1]).toMatchObject({citizens:101,ownedResidents:0,controlledResidents:0});
    expect(ceded.total).toBe(201);
  });
  it('moves residents without changing national citizenship and eligibility in foreign control',()=>{
    const rows=initializeCivilianCohorts(seeds);
    const adult=rows.find(x=>x.provinceId==='P1'&&x.ageBand==='15-64')!;
    const from:CohortKey={...adult};
    const next=applyDemographicBatch(rows,[{id:'m',tick:1,reason:'migration',fromKey:from,toKey:{...from,provinceId:'P2'},count:10}],1);
    const p=projectCohorts(next.cohorts,rights,ids);
    expect(p.provinces.map(x=>x.residents)).toEqual([90,111]);
    expect(p.countries[0]).toMatchObject({citizens:100,ownedResidents:90,controlledCitizenAdults:50,eligibleCivilianAdults:50});
    expect(p.countries[1]).toMatchObject({citizens:101,ownedResidents:111,controlledCitizenAdults:61,eligibleCivilianAdults:61});
  });
  it('separates adult stock, recruitable civilians and existing military status',()=>{
    const rows=initializeCivilianCohorts(seeds);
    const adult=rows.find(x=>x.provinceId==='P1'&&x.ageBand==='15-64')!;
    const input:PopCohort[]=rows.map(x=>x===adult?{...x,count:40}:x);
    input.push({...adult,status:'training',count:10},{...adult,status:'reserve',count:5},{...adult,status:'deployed',count:5});
    const p=projectCohorts(input,rights,ids);
    expect(p.countries[0]).toMatchObject({citizens:100,controlledCitizenAdults:60,eligibleCivilianAdults:45,mobilizedCitizens:15});
    expect(p.total).toBe(201);
  });
  it('uses fixed reference adult fraction, not current adult share',()=>{
    expect(adultMobilizationCap(600000,500)).toBe(50000);
    expect(adultMobilizationCap(400000,500)).toBe(33333);
    expect(adultMobilizationCap(600000,100)).toBe(10000);
    expect(adultMobilizationCap(0,500)).toBe(0);
    expect(adultMobilizationCap(Number.MAX_SAFE_INTEGER,6000)).toBe(Number.MAX_SAFE_INTEGER);
    expect(()=>adultMobilizationCap(100,6001)).toThrow();
  });
  it('rejects duplicate, unknown and overflowing demographic inputs',()=>{
    const rows=initializeCivilianCohorts(seeds);
    expect(()=>initializeCivilianCohorts([...seeds,seeds[0]])).toThrow('duplicate province seed');
    expect(()=>projectCohorts(rows,rights,['A'])).toThrow('invalid province authority');
    expect(()=>projectCohorts(rows,[rights[0]],ids)).toThrow('unknown cohort reference');
    expect(()=>projectCohorts([...rows,rows[0]],rights,ids)).toThrow('duplicate or empty cohort');
    expect(()=>projectCohorts([{...rows[0],citizenshipId:'Z'}],rights,ids)).toThrow('unknown cohort reference');
    expect(()=>initializeCivilianCohorts([{...seeds[0],population:Number.MAX_SAFE_INTEGER},seeds[1]])).toThrow('overflow');
  });
});
