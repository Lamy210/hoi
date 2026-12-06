import {describe,expect,it,vi} from 'vitest';
import {createEngine} from '../../src/engine/engine';
import {runTickBatch,runHourBatch} from '../../src/engine/core/tickBatch';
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

describe('worker atomic hour batch',()=>{
  it('matches repeated committed hours and acknowledges midnight orders once',async()=>{
    const pack=await loadTestPack(),a=createEngine(pack,opts),b=createEngine(pack,opts);
    for(const e of [a,b])e.queuePlayerCommand(1,'setTaxRate',{rate:.35});
    expect(runHourBatch(a,6)).toEqual({completedHours:6,completedTicks:0,appliedPlayerCommands:0});
    for(let j=0;j<6;j++)b.stepHour();
    expect(hashWorld(a.world)).toBe(hashWorld(b.world));
    expect(runHourBatch(a,24)).toEqual({completedHours:24,completedTicks:1,appliedPlayerCommands:1});
    for(let j=0;j<24;j++)b.stepHour();
    expect(a.serialize()).toEqual(b.serialize());
    expect(a.world.hourOfDay).toBe(6);
  });
  it('rolls back partial movement and the midnight command on a failed batch',async()=>{
    const e=createEngine(await loadTestPack(),opts);
    e.stepHours(20);e.queuePlayerCommand(1,'setTaxRate',{rate:.35});
    const before=e.serialize(),sys=getSystems().find(s=>s.name==='economy')!,orig=sys.fn;
    const spy=vi.spyOn(sys,'fn').mockImplementationOnce(w=>{orig(w);throw new Error('midnight fault');});
    try{
      expect(runHourBatch(e,8)).toMatchObject({completedHours:0,completedTicks:0,appliedPlayerCommands:0,error:expect.stringContaining('midnight fault')});
      expect(e.serialize()).toEqual(before);
      expect(e.world.hourOfDay).toBe(20);expect(e.world.runtime.commandsSinceLastTick).toHaveLength(1);
    }finally{spy.mockRestore();}
    expect(runHourBatch(e,8)).toEqual({completedHours:8,completedTicks:1,appliedPlayerCommands:1});
  });
  it('rejects invalid requests without mutation',async()=>{
    const e=createEngine(await loadTestPack(),opts),before=e.serialize();
    for(const n of [-1,25,1.5,NaN,Infinity,'4',null])expect(runHourBatch(e,n)).toMatchObject({completedHours:0,completedTicks:0,appliedPlayerCommands:0,error:expect.any(String)});
    expect(runHourBatch(e,0)).toEqual({completedHours:0,completedTicks:0,appliedPlayerCommands:0});
    expect(e.serialize()).toEqual(before);
  });
});
