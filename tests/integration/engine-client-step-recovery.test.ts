import {describe,expect,it,vi} from 'vitest';
import {createEngine} from '../../src/engine/engine';
import {loadTestPack} from '../helpers';
import {appStore} from '../../src/ui/store';
import {EngineClient} from '../../src/ui/engineClient';

const fake=vi.hoisted(()=>{
  type Message=Record<string,unknown>;
  class FakeWorker {
    static latest:FakeWorker;
    onmessage:((event:{data:Message})=>void)|null=null;
    onerror:((event:{message:string})=>void)|null=null;
    onmessageerror:(()=>void)|null=null;
    messages:Message[]=[];
    terminated=false;
    constructor(){FakeWorker.latest=this;}
    postMessage(m:Message){
      this.messages.push(m);
      if(m.type==='initPack') this.emit({type:'ready',requestId:m.requestId,meta:{}});
    }
    emit(data:Message){this.onmessage?.({data});}
    terminate(){this.terminated=true;}
  }
  return {FakeWorker};
});
vi.mock('../../src/engine/worker?worker&inline',()=>({default:fake.FakeWorker}));

const opts={seed:20261130,playerCountryId:'JPN',difficulty:1 as const};
describe('EngineClient step acknowledgement',()=>{
  it('keeps new rejection notices across read-only snapshots without duplicates',async()=>{
    const pack=await loadTestPack(),engine=createEngine(pack,opts),client=new EngineClient();
    try{
      await client.startGame(pack,opts);
      const worker=fake.FakeWorker.latest,snap=engine.getUiSnapshot(0);
      const id=snap.lastAlertId+1;
      const rejected={...snap,alerts:[{id,kind:'commandRejected',msgKey:'alert.commandRejected',priority:3,params:{reason:'noPath'}}],lastAlertId:id};
      worker.emit({type:'snapshot',snap:rejected,stepComplete:true,appliedPlayerCommands:1});
      expect(appStore.get().commandRejections).toHaveLength(1);
      worker.emit({type:'snapshot',snap:rejected,appliedPlayerCommands:0});
      worker.emit({type:'snapshot',snap:{...rejected,alerts:[]},appliedPlayerCommands:0});
      expect(appStore.get().commandRejections).toHaveLength(1);
      appStore.set({commandRejections:[]});
      worker.emit({type:'snapshot',snap:rejected,appliedPlayerCommands:0});
      expect(appStore.get().commandRejections).toHaveLength(0);
    }finally{client.dispose();}
  });
  it('auto-commits a direct paused order exactly once without advancing time',async()=>{
    const pack=await loadTestPack(),engine=createEngine(pack,opts),client=new EngineClient();
    try{
      await client.startGame(pack,opts);
      const worker=fake.FakeWorker.latest,snap=engine.getUiSnapshot(0);
      const p={units:[1],target:2};
      expect(client.directTacticalOrder('travelUnits',p)).toBe(true);
      expect(worker.messages.slice(-2)).toEqual([
        {type:'command',cmdType:'travelUnits',p},
        {type:'applyTacticalOrders',sinceAlertId:0,deferMixed:true}
      ]);
      expect(client.directTacticalOrder('haltUnits',{units:[1]})).toBe(false);
      expect(client.step(1,0)).toBe(false);
      worker.emit({type:'snapshot',snap,stepComplete:true,completedTicks:0,appliedPlayerCommands:1});
      expect(appStore.get()).toMatchObject({pendingCommands:0,snap:{tick:0}});
      appStore.set({speed:4});
      expect(client.directTacticalOrder('haltUnits',{units:[1]})).toBe(true);
      expect(worker.messages.at(-1)).toMatchObject({type:'applyTacticalOrders',deferMixed:true});
      expect(worker.messages.filter(m=>m.type==='applyTacticalOrders')).toHaveLength(2);
    }finally{client.dispose();}
  });
  it('commits a running direct order after an in-flight batch without duplicate dispatch',async()=>{
    const pack=await loadTestPack(),engine=createEngine(pack,opts),client=new EngineClient();
    try{
      await client.startGame(pack,opts);
      const worker=fake.FakeWorker.latest,snap=engine.getUiSnapshot(0);
      appStore.set({speed:4});
      expect(client.stepHours(16,0)).toBe(true);
      expect(client.directTacticalOrder('haltUnits',{units:[1]})).toBe(true);
      expect(worker.messages.at(-1)).toMatchObject({type:'command',cmdType:'haltUnits'});
      expect(client.stepHours(16,0)).toBe(false);
      worker.emit({type:'snapshot',snap,stepComplete:true,appliedPlayerCommands:0});
      expect(worker.messages.at(-1)).toMatchObject({type:'applyTacticalOrders',deferMixed:true});
      expect(client.stepHours(16,0)).toBe(false);
      // Mixed queue can defer the order; no spin or resubmission.
      worker.emit({type:'snapshot',snap,stepComplete:true,appliedPlayerCommands:0});
      expect(worker.messages.filter(m=>m.type==='applyTacticalOrders')).toHaveLength(1);
      expect(worker.messages.filter(m=>m.type==='command')).toHaveLength(1);
      expect(appStore.get()).toMatchObject({speed:4,pendingCommands:1});
      expect(client.stepHours(16,0)).toBe(true);
    }finally{client.dispose();}
  });
  it('uses the same in-flight barrier for hourly movement',async()=>{
    const pack=await loadTestPack(),engine=createEngine(pack,opts),client=new EngineClient();
    try{
      await client.startGame(pack,opts);
      const worker=fake.FakeWorker.latest;
      expect(client.stepHour(0)).toBe(true);
      expect(worker.messages.at(-1)).toEqual({type:'stepHour',sinceAlertId:0});
      expect(client.stepHour(0)).toBe(false);expect(client.step(1,0)).toBe(false);
      engine.stepHour();
      worker.emit({type:'snapshot',snap:engine.getUiSnapshot(0),stepComplete:true,completedTicks:0,appliedPlayerCommands:0});
      expect(appStore.get().snap).toMatchObject({tick:0,hourOfDay:1});
      appStore.set({speed:4});
      expect(client.stepHours(16,0)).toBe(true);
      expect(worker.messages.at(-1)).toEqual({type:'stepHours',hours:16,sinceAlertId:0});
      expect(client.stepHours(16,0)).toBe(false);
    }finally{client.dispose();}
  });
  it('does not release an in-flight step on independent snapshot and acknowledges only consumed orders',async()=>{
    const pack=await loadTestPack(),engine=createEngine(pack,opts),client=new EngineClient();
    try{
      await client.startGame(pack,opts);
      const worker=fake.FakeWorker.latest,hook=vi.fn();
      client.onSnapshotHook=hook;
      const snap=engine.getUiSnapshot(0);
      appStore.set({speed:4,pendingCommands:2});
      expect(client.step(5,0)).toBe(true);
      expect(client.step(1,0)).toBe(false);
      worker.emit({type:'snapshot',snap,appliedPlayerCommands:0});
      expect(hook).not.toHaveBeenCalled();
      expect(client.step(1,0)).toBe(false);
      await expect(client.save()).rejects.toThrow('Step in progress');
      await expect(client.load(new Uint8Array())).rejects.toThrow('Step in progress');
      engine.stepTick();engine.stepTick();
      worker.emit({type:'snapshot',snap:engine.getUiSnapshot(0),stepComplete:true,completedTicks:2,appliedPlayerCommands:1,error:'third day failed'});
      expect(appStore.get()).toMatchObject({speed:0,pendingCommands:1,statusMessage:'third day failed',snap:{tick:2}});
      expect(hook).toHaveBeenCalledTimes(1);
      expect(client.step(1,0)).toBe(true);
      expect(worker.messages.filter(m=>m.type==='step')).toHaveLength(2);
      worker.emit({type:'error',stepFatal:true,message:'snapshot failed'});
      expect(worker.terminated).toBe(true);
      expect(client.step(1,0)).toBe(false);
      expect(appStore.get()).toMatchObject({speed:0,statusMessage:'snapshot failed'});
      expect(hook).toHaveBeenCalledTimes(2);
    }finally{client.dispose();}
  });
});
