import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {applyCommands} from '../../src/engine/core/command';
import {planSeaTransfer,validateSeaTransitStores,LANDING_ORG_COST} from '../../src/engine/naval/seaTransfer';
import {advanceMovementSlice,isCombatPresent} from '../../src/engine/systems/movement';
import {startWar} from '../../src/engine/military/war';
async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const u=w.units.find(x=>x.owner===w.playerCountry)!;
  u.loc=w.prov.id.indexOf('JP-27');u.path=[];u.org=100;
  return {e,w,u,target:w.prov.id.indexOf('JP-13')};
}
describe('port sea transfer',()=>{
  it('reserves finite capacity, persists and arrives only after the full duration',async()=>{
    const {e,w,u,target}=await fixture(),origin=u.loc;
    const plan=planSeaTransfer(w,[u.id],target);
    expect(plan.reason).toBeNull();
    const t=plan.units[0].transit;
    expect(t.durationHours).toBeGreaterThan(0);
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'seaTransportUnits',p:{units:[u.id],target}}])[0].ok).toBe(true);
    expect(isCombatPresent(w,u)).toBe(false);expect(validateSeaTransitStores(w)).toEqual([]);
    const saved=e.serialize(),other=await createTestEngine();expect(other.loadFrom(saved).ok).toBe(true);
    for(let j=0;j<t.durationHours-1;j++)advanceMovementSlice(w,u,1/24);
    expect(u.loc).toBe(origin);expect(u.seaTransit).toBeDefined();
    expect(advanceMovementSlice(w,u,1/24).combatBoundary).toBe(true);
    expect(u.loc).toBe(target);expect(u.seaTransit).toBeUndefined();expect(isCombatPresent(w,u)).toBe(true);
  });
  it('rejects an over-capacity batch without changing any unit',async()=>{
    const {w,u,target}=await fixture();
    const units=Array.from({length:9},()=>({...structuredClone(u),id:w.nextUnitId++,commanderId:-1}));
    w.units.push(...units);
    expect(planSeaTransfer(w,units.map(x=>x.id),target).reason).toBe('noTransportCapacity');
    expect(units.every(x=>!x.path.length&&!x.seaTransit)).toBe(true);
  });
  it('permits enemy port landing only during war and releases capacity on invalidation',async()=>{
    const {w,u}=await fixture(),target=w.prov.id.indexOf('KR-26'),enemy=w.prov.controller[target],origin=u.loc;
    expect(planSeaTransfer(w,[u.id],target).reason).toBe('noPortAccess');
    startWar(w,u.owner,enemy,true);
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'seaTransportUnits',p:{units:[u.id],target}}])[0].ok).toBe(true);
    expect(u.seaTransit?.landing).toBe(true);expect(u.org).toBe(100-LANDING_ORG_COST);
    w.wars=[];
    expect(advanceMovementSlice(w,u,1/24).usedDays).toBe(0);
    expect(u.loc).toBe(origin);expect(u.seaTransit).toBeUndefined();expect(u.path).toEqual([]);
  });
});
