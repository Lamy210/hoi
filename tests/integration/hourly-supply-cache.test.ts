import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {refreshHourlySupply,recomputeSupply} from '../../src/engine/systems/logistics';
import {startWar} from '../../src/engine/military/war';
describe('hourly supply graph cache',()=>{
  it('matches full graph and capacity refresh across control, war and movement changes',async()=>{
    const e=await createTestEngine(),w=e.world;
    const verify=()=>{
      refreshHourlySupply(w);
      const graph=structuredClone(w.runtime.graphEff),eff=[...w.runtime.supplyEff],capacity=new Map(w.runtime.unitSupplyFactor);
      recomputeSupply(w);
      expect(w.runtime.graphEff).toEqual(graph);
      expect(w.runtime.supplyEff).toEqual(eff);
      expect(w.runtime.unitSupplyFactor).toEqual(capacity);
    };
    refreshHourlySupply(w);
    const reference=w.runtime.graphEff.get(w.playerCountry);
    const u=w.units.find(x=>x.owner===w.playerCountry)!;
    u.loc=w.prov.id.indexOf('JP-13');
    refreshHourlySupply(w);expect(w.runtime.graphEff.get(w.playerCountry)).toBe(reference);
    verify();
    const enemy=w.units.find(x=>x.owner!==w.playerCountry)!;
    startWar(w,w.playerCountry,enemy.owner,true);verify();
    w.prov.controller[u.loc]=enemy.owner;verify();
    w.prov.controller[u.loc]=w.playerCountry;verify();
  });
});
