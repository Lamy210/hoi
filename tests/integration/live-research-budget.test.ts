import {describe,it,expect} from 'vitest';
import {decode,encode} from '@msgpack/msgpack';
import {createTestEngine} from '../helpers';
import {getSystems} from '../../src/engine/core/scheduler';
import {researchPointsPerDay,researchEraPenalty,techDefs,researchBudget} from '../../src/engine/systems/research';
import {civilFromDays} from '../../src/engine/clock/date';
import {savePayloadChecksum,type SaveHeader} from '../../src/engine/save/serialize';
import {hashWorld} from '../../src/engine/core/hash';
import {CURRENT_RULESET_VERSION} from '../../src/engine/core/ruleset';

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
  it('projects the same budget to UI and applies future penalty after allocation',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    const a=techDefs(w).find(t=>t.id==='industry-basic')!,b=techDefs(w).find(t=>t.id==='small-arms-next')!;
    w.research[c].active=[{id:a.id,progress:0},{id:b.id,progress:0}];
    const year=civilFromDays(w.epochDays+w.tick).y;
    const before=hashWorld(w),budget=researchBudget(w,c,year);
    expect(budget.allocations).toHaveLength(2);
    expect(budget.allocations[0].allocatedRP).toBeCloseTo(budget.totalRP/2);
    expect(budget.allocations[1].eraPenalty).toBeGreaterThan(1);
    expect(budget.allocations[1].progressPerDay).toBeLessThan(budget.allocations[0].progressPerDay);
    const view=e.getUiSnapshot(0).countries[c].research;
    expect(view.totalRP).toBe(budget.totalRP);
    expect(view.allocations).toEqual(budget.allocations);
    expect(hashWorld(w)).toBe(before);
    getSystems().find(s=>s.name==='research')!.fn(w);
    for(const a of budget.allocations)expect(w.research[c].active.find(x=>x.id===a.id)?.progress).toBeCloseTo(a.progressPerDay);
  });
  it('does not redistribute unused RP when a project completes',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    const a=techDefs(w).find(t=>t.id==='industry-basic')!,b=techDefs(w).find(t=>t.id==='medical-basic')!;
    const year=civilFromDays(w.epochDays+w.tick).y;
    const rp=researchPointsPerDay(w,c);
    w.research[c].active=[{id:a.id,progress:a.days-0.001},{id:b.id,progress:0}];
    getSystems().find(s=>s.name==='research')!.fn(w);
    expect(w.research[c].done.filter(id=>id===a.id)).toHaveLength(1);
    expect(w.research[c].active).toHaveLength(1);
    expect(w.research[c].active[0].progress).toBeCloseTo(rp/2/researchEraPenalty(year,b.year));
  });
  it('zero capacity or no active projects does not create allocated RP',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    const year=civilFromDays(w.epochDays+w.tick).y;
    expect(researchBudget(w,c,year).allocations).toEqual([]);
    w.gdp[c]=0;w.countries.milFactories[c]=0;
    w.research[c].active=[{id:'industry-basic',progress:0}];
    expect(researchBudget(w,c,year)).toMatchObject({totalRP:0,allocations:[{allocatedRP:0,progressPerDay:0}]});
    getSystems().find(s=>s.name==='research')!.fn(w);
    expect(w.research[c].active[0].progress).toBe(0);
  });
  it('uses a new ruleset and rejects a previous v23 ruleset even with a valid CRC',async()=>{
    const e=await createTestEngine(),saved=e.serialize();
    expect(CURRENT_RULESET_VERSION).not.toBe('orbis-live-1');
    const blob=decode(saved) as {header:SaveHeader;stores:Record<string,unknown>;payloadChecksum:number};
    blob.header.rulesetVersion='orbis-live-1';
    blob.payloadChecksum=savePayloadChecksum(blob.header,blob.stores);
    expect(e.loadFrom(encode(blob))).toEqual({ok:false,violations:['unsupported ruleset version']});
    expect(e.serialize()).toEqual(saved);
  });
});
