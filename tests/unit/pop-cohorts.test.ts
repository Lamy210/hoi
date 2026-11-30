import {describe,it,expect} from 'vitest';
import {applyDemographicBatch,splitAgeCounts,type CohortKey,type PopulationEvent,type PopCohort} from '../../src/engine/core/popCohorts';
const child:CohortKey={provinceId:'P1',citizenshipId:'A',ageBand:'0-14',occupation:'unemployed',status:'civilian',residenceStatus:'resident',literacyBand:'basic'};
const adult:CohortKey={...child,ageBand:'15-64'};
const elder:CohortKey={...adult,ageBand:'65+'};
const migrant:CohortKey={...adult,provinceId:'P2',residenceStatus:'displaced'};
const soldier:CohortKey={...adult,status:'deployed'};
const rows:PopCohort[]=[{...child,count:25},{...adult,count:60},{...elder,count:15},{...soldier,count:10}];
function event(id:string,reason:PopulationEvent['reason'],fromKey:CohortKey|null,toKey:CohortKey|null,count:number):PopulationEvent{
  return {id,tick:1,reason,fromKey,toKey,count};
}
describe('sparse integer cohort transitions',()=>{
  it('splits initial ages exactly, including safe integer boundaries and ties',()=>{
    expect(splitAgeCounts(100,[2500,6000,1500])).toEqual({'0-14':25,'15-64':60,'65+':15});
    expect(splitAgeCounts(1,[5000,5000,0])).toEqual({'0-14':1,'15-64':0,'65+':0});
    const n=Number.MAX_SAFE_INTEGER;
    expect(Object.values(splitAgeCounts(n,[2500,6000,1500])).reduce((a,b)=>a+b,0)).toBe(n);
    expect(()=>splitAgeCounts(100,[2500,6000,1400])).toThrow();
  });
  it('separates births, deaths, aging and migration and preserves citizenship',()=>{
    const events=[event('b','birth',null,child,4),event('d','naturalDeath',elder,null,2),
      event('w','warDeath',soldier,null,3),event('a','age',child,adult,5),
      event('e','age',adult,elder,6),event('m','migration',adult,migrant,10)];
    const before=structuredClone(rows);
    const result=applyDemographicBatch(rows,events,1);
    expect(result).toMatchObject({births:4,naturalDeaths:2,warDeaths:3,aged:11,migrated:10,populationBefore:110,populationAfter:109});
    const count=(key:CohortKey)=>result.cohorts.find(c=>Object.entries(key).every(([k,v])=>c[k as keyof CohortKey]===v))?.count;
    expect([count(child),count(adult),count(elder),count(migrant),count(soldier)]).toEqual([24,49,19,10,7]);
    expect(result.cohorts.every(c=>c.citizenshipId==='A')).toBe(true);
    expect(rows).toEqual(before);
    expect(applyDemographicBatch([...rows].reverse(),[...events].reverse(),1)).toEqual(result);
  });
  it('rejects double spending and does not spend same-tick arrivals',()=>{
    expect(()=>applyDemographicBatch(rows,[event('a','age',adult,elder,40),event('m','migration',adult,migrant,21)],1)).toThrow('cohort overdraw');
    expect(()=>applyDemographicBatch(rows,[event('b','birth',null,child,10),event('a','age',child,adult,26)],1)).toThrow('cohort overdraw');
    expect(()=>applyDemographicBatch(rows,[event('m','migration',adult,migrant,10),event('r','migration',migrant,adult,1)],1)).toThrow('cohort overdraw');
  });
  it('rejects invalid identity, state, event and age transitions',()=>{
    const m=event('m','migration',adult,migrant,1);
    for(const e of [event('a','age',child,elder,1),event('m','migration',adult,{...migrant,citizenshipId:'B'},1),
      event('m','migration',soldier,{...soldier,provinceId:'P2'},1),event('b','birth',null,adult,1),
      event('d','naturalDeath',child,adult,1),{...m,count:0.5},{...m,count:0},{...m,tick:2}]){
      expect(()=>applyDemographicBatch(rows,[e],1)).toThrow();
    }
    expect(()=>applyDemographicBatch(rows,[m,m],1)).toThrow('duplicate population event');
    expect(()=>applyDemographicBatch([...rows,rows[0]],[],1)).toThrow('duplicate or empty cohort');
    expect(()=>applyDemographicBatch([{...child,count:0}],[],1)).toThrow();
  });
  it('rejects overflow and drops exhausted cohorts without changing inputs',()=>{
    expect(()=>applyDemographicBatch([{...child,count:Number.MAX_SAFE_INTEGER}],[event('b','birth',null,child,1)],1)).toThrow('overflow');
    const result=applyDemographicBatch([{...child,count:1}],[event('d','naturalDeath',child,null,1)],1);
    expect(result.cohorts).toEqual([]);expect(result.populationAfter).toBe(0);
  });
});
