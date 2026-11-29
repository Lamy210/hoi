import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {getSystems} from '../../src/engine/core/scheduler';
import {researchPointsPerDay,researchEraPenalty,techDefs} from '../../src/engine/systems/research';
import {civilFromDays} from '../../src/engine/clock/date';

describe('実ゲームの研究RP保存',()=>{
  it('2枠でも国家RPが倍増しない',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    const a=techDefs(w).find(t=>t.id==='industry-basic')!,b=techDefs(w).find(t=>t.id==='medical-basic')!;
    const year=civilFromDays(w.epochDays+w.tick).y;
    const rp=researchPointsPerDay(w,c);
    expect(rp).toBeGreaterThan(0);
    const run=getSystems().find(s=>s.name==='research')!.fn;
    w.research[c].active=[{id:a.id,progress:0}];
    run(w);
    const single=w.research[c].active[0].progress*researchEraPenalty(year,a.year);
    w.research[c].active=[{id:a.id,progress:0},{id:b.id,progress:0}];
    run(w);
    const combined=w.research[c].active.reduce((s,x)=>s+x.progress*researchEraPenalty(year,x.id===a.id?a.year:b.year),0);
    expect(single).toBeCloseTo(rp);
    expect(combined).toBeCloseTo(rp);
  });
});
