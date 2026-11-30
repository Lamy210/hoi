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
