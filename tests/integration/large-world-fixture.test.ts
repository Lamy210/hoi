import {describe,it,expect,vi} from 'vitest';
import {loadTestPack} from '../helpers';
import {makeLargeWorldPack,createLargeWorldEngine} from '../../tools/largeWorldFixture';
import {hashWorld} from '../../src/engine/core/hash';
import {checkpointWorld} from '../../src/engine/core/tickTransaction';
import {getSystems} from '../../src/engine/core/scheduler';

describe('large world benchmark fixture',()=>{
  it('has 2000 connected-grid provinces, 500 divisions and 20 valid initial fronts',async()=>{
    const base=await loadTestPack(),pack=makeLargeWorldPack(base);
    expect(pack.provinces).toHaveLength(2000);
    expect(pack.edges).toHaveLength(3910);
    expect(new Set(pack.provinces.map(p=>p.id)).size).toBe(2000);
    expect(pack.countries).toHaveLength(5);
    expect(pack.events).toEqual([]);
    expect(pack.maritime).toBeUndefined();
    expect(base.manifest.id).not.toBe(pack.manifest.id);
    for(const mode of ['peace','war'] as const){
      const e=createLargeWorldEngine(pack,mode,true),w=e.world;
      expect(w.units).toHaveLength(500);
      expect(w.fronts).toHaveLength(20);
      expect(w.units.filter(u=>u.frontId>=0)).toHaveLength(100);
      expect(w.wars).toHaveLength(mode==='war'?4:0);
      expect(w.fronts.filter(f=>f.stance==='attack')).toHaveLength(mode==='war'?12:0);
      expect(w.fronts.every(f=>f.paused===(mode==='peace'))).toBe(true);
      for(const f of w.fronts){
        expect(f.provinces.every(p=>w.prov.owner[p]===f.owner)).toBe(true);
        expect(w.units.filter(u=>u.frontId===f.id)).toHaveLength(5);
      }
    }
  });
  it('rolls back a failed tick at full fixture size, then matches normal execution',async()=>{
    const pack=makeLargeWorldPack(await loadTestPack());
    const e=createLargeWorldEngine(pack,'war',true),control=createLargeWorldEngine(pack,'war',false);
    const before=checkpointWorld(e.world),bytes=e.serialize();
    const sys=getSystems().find(s=>s.name==='economy')!,original=sys.fn;
    const spy=vi.spyOn(sys,'fn').mockImplementationOnce(w=>{original(w);throw new Error('large-world failure')});
    try{
      expect(()=>e.stepTick()).toThrow('large-world failure');
      expect(e.world.tick).toBe(before.tick);
      expect(e.serialize()).toEqual(bytes);
      expect(e.world.runtime.graphEff).toEqual(before.runtime.graphEff);
    }finally{spy.mockRestore();}
    e.stepTick();control.stepTick();
    expect(hashWorld(e.world)).toBe(hashWorld(control.world));
    expect(e.serialize()).toEqual(control.serialize());
  });
});
