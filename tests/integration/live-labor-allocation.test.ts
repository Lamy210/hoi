import {describe,it,expect,vi} from 'vitest';
import {createTestEngine} from '../helpers';
import {laborBudgets,laborBudget,withDailyLabor,LABOR_RULES} from '../../src/engine/systems/labor';
import {dailyEquipmentOutput} from '../../src/engine/systems/production';
import {researchPointsPerDay} from '../../src/engine/systems/research';
import {getSystems} from '../../src/engine/core/scheduler';
import {hashWorld} from '../../src/engine/core/hash';

describe('exclusive aggregate civilian labor',()=>{
  it('reserves each person once and projects the same estimate',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    const before=hashWorld(w),rows=laborBudgets(w);
    for(const b of rows){
      expect(b.industry+b.researchers+b.construction+b.services+b.unallocated).toBe(b.available);
      expect(b.industry).toBeLessThanOrEqual(b.industryDemand);
      expect(b.researchers).toBeLessThanOrEqual(b.researchDemand);
      expect(b.construction).toBeLessThanOrEqual(b.constructionDemand);
      expect(b.services).toBeLessThanOrEqual(b.serviceDemand);
    }
    expect(e.getUiSnapshot(0).countries[c].laborBudget).toEqual(rows[c]);
    expect(hashWorld(w)).toBe(before);
  });
  it('mobilization removes civilian labor; zero labor prevents output and research',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    const original=laborBudget(w,c).available;
    w.countries.manpowerPool[c]+=1000;
    expect(laborBudget(w,c).available).toBe(original-1000);
    for(let p=0;p<w.prov.count;p++)if(w.prov.owner[p]===c)w.prov.controller[p]=(c+1)%w.countries.count;
    expect(laborBudget(w,c).available).toBe(0);
    expect(dailyEquipmentOutput(w,c)).toEqual({infantry:0,artillery:0});
    expect(researchPointsPerDay(w,c)).toBe(0);
    w.productionMode[c]='lines';
    expect(dailyEquipmentOutput(w,c)).toEqual({infantry:0,artillery:0});
    const before=w.productionLines.filter(l=>l.country===c).map(l=>l.efficiency);
    getSystems().find(s=>s.name==='production')!.fn(w);
    expect(w.productionLines.filter(l=>l.country===c).map(l=>l.efficiency)).toEqual(before);
  });
  it('shares one frozen allocation during the day and clears it even on failure',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    const before=laborBudget(w,c).available;
    expect(()=>withDailyLabor(w,()=>{
      w.countries.manpowerPool[c]+=1000;
      expect(laborBudget(w,c).available).toBe(before);
      throw new Error('fault');
    })).toThrow('fault');
    expect(w.runtime.dailyLabor).toBeUndefined();
    expect(laborBudget(w,c).available).toBe(before-1000);
    const sys=getSystems().find(s=>s.name==='economy')!;
    const spy=vi.spyOn(sys,'fn').mockImplementationOnce(()=>{throw new Error('daily fault')});
    try{expect(()=>e.stepTick()).toThrow('daily fault');expect(w.runtime.dailyLabor).toBeUndefined();}
    finally{spy.mockRestore();}
  });
  it('does not create free staffing when capacity expands within a day',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    w.gdp[c]=0;w.countries.milFactories[c]=0;
    withDailyLabor(w,()=>{
      expect(laborBudget(w,c).industry).toBe(0);
      expect(laborBudget(w,c).researchers).toBe(0);
      w.gdp[c]=1000000;w.countries.milFactories[c]=10;
      expect(researchPointsPerDay(w,c)).toBe(0);
      expect(dailyEquipmentOutput(w,c)).toEqual({infantry:0,artillery:0});
    });
    expect(researchPointsPerDay(w,c)).toBeGreaterThan(0);
  });
  it('staffs construction by ID and stops occupied construction without spending',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry,p=w.countries.capital[c];
    w.countries.milFactories[c]=0;w.gdp[c]=0;
    for(let i=0;i<w.prov.count;i++)if(w.prov.owner[i]===c)w.prov.population[i]=0;
    w.countries.manpowerPool[c]=0;
    w.units=w.units.filter(u=>u.owner!==c);
    w.trainingQueue=w.trainingQueue.filter(o=>o.country!==c);
    w.prov.population[p]=(LABOR_RULES.workersPerConstruction+100)/0.55;
    w.constructionQueue=[2,1].map(id=>({id,country:c,prov:p,type:'milFactory',cost:8000,costPaid:0,daysTotal:100,daysProgress:0,paused:false}));
    const budget=laborBudget(w,c);
    expect(budget.staffedProjects).toEqual([1]);
    const run=getSystems().find(s=>s.name==='construction')!.fn;
    w.treasury[c]=10000;
    withDailyLabor(w,()=>run(w));
    expect(w.constructionQueue.find(x=>x.id===1)?.daysProgress).toBe(1);
    expect(w.constructionQueue.find(x=>x.id===2)?.daysProgress).toBe(0);
    const money=w.treasury[c];
    w.prov.controller[p]=(c+1)%w.countries.count;
    withDailyLabor(w,()=>run(w));
    expect(w.treasury[c]).toBe(money);
    expect(w.constructionQueue.every(x=>x.paused)).toBe(true);
  });
});
