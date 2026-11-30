import {describe,expect,it,vi} from 'vitest';
import {createEngine} from '../../src/engine/engine';
import {runTickBatch} from '../../src/engine/core/tickBatch';
import {getSystems} from '../../src/engine/core/scheduler';
import {hashWorld} from '../../src/engine/core/hash';
import {loadTestPack} from '../helpers';

const opts={seed:20261130,playerCountryId:'JPN',difficulty:1 as const,atomicTicks:true};
describe('worker atomic day batch',()=>{
  it('keeps pending orders and sequence when the first day fails',async()=>{
    const e=createEngine(await loadTestPack(),opts);
    e.queuePlayerCommand(1,'setTaxRate',{rate:0.35});
    const before=e.serialize();
    const sys=getSystems().find(s=>s.name==='economy')!;
    const orig=sys.fn;
    const spy=vi.spyOn(sys,'fn').mockImplementationOnce(w=>{orig(w);throw new Error('first day')});
    try{
      expect(runTickBatch(e,4)).toMatchObject({completedTicks:0,appliedPlayerCommands:0,error:expect.stringContaining('first day')});
      expect(e.serialize()).toEqual(before);
      expect(e.world.runtime.commandsSinceLastTick).toHaveLength(1);
    }finally{spy.mockRestore();}
    expect(runTickBatch(e,1)).toEqual({completedTicks:1,appliedPlayerCommands:1});
    expect(e.world.commandWatermarks.player).toBe(1);
    expect(e.world.taxRate[e.world.playerCountry]).toBe(0.35);
  });
  it('retains successful days, acknowledges orders once, and resumes from the failed day',async()=>{
    const pack=await loadTestPack(),e=createEngine(pack,opts),control=createEngine(pack,opts);
    for(const engine of [e,control])engine.queuePlayerCommand(1,'setTaxRate',{rate:0.35});
    const sys=getSystems().find(s=>s.name==='economy')!,orig=sys.fn;
    const spy=vi.spyOn(sys,'fn').mockImplementation(w=>{orig(w);if(w.tick===3)throw new Error('third day')});
    try{
      expect(runTickBatch(e,5)).toMatchObject({completedTicks:2,appliedPlayerCommands:1,error:expect.stringContaining('third day')});
      expect(e.world.tick).toBe(2);
      expect(e.world.runtime.commandsSinceLastTick.filter(c=>c.issuer==='player')).toHaveLength(0);
    }finally{spy.mockRestore();}
    expect(runTickBatch(control,2)).toEqual({completedTicks:2,appliedPlayerCommands:1});
    expect(e.serialize()).toEqual(control.serialize());
    expect(runTickBatch(e,3)).toEqual({completedTicks:3,appliedPlayerCommands:0});
    runTickBatch(control,3);
    expect(hashWorld(e.world)).toBe(hashWorld(control.world));
    expect(e.serialize()).toEqual(control.serialize());
  });
  it('does not consume orders or advance on invalid or zero tick requests',async()=>{
    const e=createEngine(await loadTestPack(),opts);
    e.queuePlayerCommand(1,'setTaxRate',{rate:0.35});
    const before=e.serialize();
    for(const n of [-1,0.5,Infinity,NaN,10001,'1',null]){
      expect(runTickBatch(e,n)).toMatchObject({completedTicks:0,appliedPlayerCommands:0,error:expect.any(String)});
      expect(e.serialize()).toEqual(before);
    }
    expect(runTickBatch(e,0)).toEqual({completedTicks:0,appliedPlayerCommands:0});
    expect(e.serialize()).toEqual(before);
  });
});
