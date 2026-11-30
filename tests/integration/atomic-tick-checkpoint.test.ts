import {describe,expect,it,vi} from 'vitest';
import {createEngine} from '../../src/engine/engine';
import {hashWorld} from '../../src/engine/core/hash';
import {getSystems} from '../../src/engine/core/scheduler';
import {PCG32} from '../../src/engine/core/rng';
import {checkpointWorld} from '../../src/engine/core/tickTransaction';
import {loadTestPack} from '../helpers';

const opts={seed:20261130,playerCountryId:'JPN',difficulty:1 as const};
describe('live tick checkpoint',()=>{
  it('restores command effects, daily updates, runtime and RNG after a real scheduled system throws',async()=>{
    const pack=await loadTestPack();
    const e=createEngine(pack,{...opts,atomicTicks:true}),control=createEngine(pack,opts);
    const w=e.world,c=w.playerCountry;
    for(const engine of [e,control]){
      engine.world.runtime.rngCache.test=PCG32.fromSeed(42,7);
      engine.queuePlayerCommand(1,'setTaxRate',{rate:0.35});
    }
    const before=checkpointWorld(w),saved=e.serialize(),beforeHash=hashWorld(w);
    const sys=getSystems().find(s=>s.name==='economy')!;
    const original=sys.fn;
    const error=new Error('injected economy failure');
    let progressed=false;
    const spy=vi.spyOn(sys,'fn').mockImplementationOnce(candidate=>{
      original(candidate);
      progressed=candidate.tick===before.tick+1&&candidate.taxRate[c]===0.35&&candidate.commandWatermarks.player===1;
      candidate.runtime.rngCache.test.nextUint();
      candidate.runtime.graphEff.set(c,[123]);
      candidate.runtime.seenWars.add(987);
      candidate.runtime.commandsSinceLastTick.push({issuer:'player',seq:99,type:'setTaxRate',p:{rate:0.1}});
      candidate.nextAlertId+=7;
      throw error;
    });
    try{
      expect(()=>e.stepTick()).toThrow(error);
      expect(progressed).toBe(true);
      expect(e.world).toBe(w);
      expect(hashWorld(w)).toBe(beforeHash);
      expect(e.serialize()).toEqual(saved);
      expect(w.runtime.graphEff).toEqual(before.runtime.graphEff);
      expect(w.runtime.seenWars).toEqual(before.runtime.seenWars);
      expect(w.runtime.commandsSinceLastTick).toEqual(before.runtime.commandsSinceLastTick);
      expect(w.runtime.alerts).toEqual(before.runtime.alerts);
      expect(w.runtime.rngCache.test).toBeInstanceOf(PCG32);
      expect(w.runtime.rngCache.test.toParts()).toEqual(before.runtime.rngCache.test.toParts());
    }finally{spy.mockRestore();}
    e.stepTick();control.stepTick();
    expect(hashWorld(e.world)).toBe(hashWorld(control.world));
    expect(e.serialize()).toEqual(control.serialize());
    expect(w.commandWatermarks.player).toBe(1);
    expect(w.taxRate[c]).toBe(0.35);
  });
  it('successful ticks preserve the existing live path and deterministic save bytes',async()=>{
    const pack=await loadTestPack();
    const a=createEngine(pack,{...opts,atomicTicks:true}),b=createEngine(pack,opts);
    const w=a.world;
    for(let day=0;day<35;day++){
      if(day===0||day===10){
        for(const e of [a,b]) e.queuePlayerCommand(day+1,'setBudgetEdu',{rate:0.7});
      }
      a.stepTick();b.stepTick();
      expect(a.world).toBe(w);
      expect(hashWorld(a.world),'day '+day).toBe(hashWorld(b.world));
    }
    expect(a.serialize()).toEqual(b.serialize());
  });
});
