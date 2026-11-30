import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {applyCommands} from '../../src/engine/core/command';
import {getSystems} from '../../src/engine/core/scheduler';
import {manpowerBudgets,replenishManpower,tickPopulation,MANPOWER_RATE_MONTHLY,capManpowerPools} from '../../src/engine/systems/population';

describe('実ゲーム人的資源の上限と自然補充',()=>{
  it('生産は人的資源を増やさず人口だけが日次補充する',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    w.countries.manpowerPool[c]=0;
    getSystems().find(s=>s.name==='production')!.fn(w);
    expect(w.countries.manpowerPool[c]).toBe(0);
    tickPopulation(w);
    const expected=manpowerBudgets(w)[c].recruitablePopulation*MANPOWER_RATE_MONTHLY/w.daysPerMonth;
    expect(w.countries.manpowerPool[c]).toBeCloseTo(expected,6);
  });
  it('訓練予約だけを数え、法定上限から現役と予約を引く',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry,p=w.countries.capital[c];
    w.countries.manpowerPool[c]=20000;
    w.countries.infEquipmentStock[c]=10000;w.countries.artEquipmentStock[c]=10000;
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'startTraining',p:{templateId:'light-v1',province:p}}])[0].ok).toBe(true);
    expect(applyCommands(w,[{issuer:'player',seq:2,type:'enqueueTraining',p:{templateId:'light-v1',province:p,priority:5,autoDeploy:false}}])[0].ok).toBe(true);
    const b=manpowerBudgets(w)[c];
    expect(b.training).toBe(5000);
    expect(b.deployed).toBe(w.units.filter(u=>u.owner===c&&!u.destroyed).reduce((s,u)=>s+u.manpower,0));
    expect(b.freeLimit).toBe(Math.max(0,b.mobilizationLimit-b.deployed-b.training));
    w.countries.manpowerPool[c]=b.mobilizationLimit+1;
    replenishManpower(w);
    expect(w.countries.manpowerPool[c]).toBeCloseTo(b.freeLimit);
  });
  it('日次の法律変更後にも上限を確定し、UIに同じ値を投影する',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry;
    w.laws[c].conscription=2;
    w.countries.manpowerPool[c]=manpowerBudgets(w)[c].freeLimit;
    w.lawQueue[c]={slot:'conscription',target:0,startTick:w.tick,enactDays:1,cost:0};
    e.stepTick();
    expect(w.laws[c].conscription).toBe(0);
    const b=manpowerBudgets(w)[c];
    expect(w.countries.manpowerPool[c]).toBeLessThanOrEqual(b.freeLimit);
    expect(e.getUiSnapshot(0).countries[c].manpowerBudget).toEqual(b);
    w.countries.manpowerPool[c]=b.freeLimit+100;
    capManpowerPools(w);
    expect(w.countries.manpowerPool[c]).toBe(b.freeLimit);
  });
  it('全領土占領で新規人力は0だが現役は維持する',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.playerCountry,other=(c+1)%w.countries.count;
    const before=manpowerBudgets(w)[c].deployed;
    for(let p=0;p<w.prov.count;p++)if(w.prov.owner[p]===c)w.prov.controller[p]=other;
    const b=manpowerBudgets(w)[c];
    expect(b.recruitablePopulation).toBe(0);
    expect(b.freeLimit).toBe(0);
    replenishManpower(w);
    expect(w.countries.manpowerPool[c]).toBe(0);
    expect(manpowerBudgets(w)[c].deployed).toBe(before);
  });
});
