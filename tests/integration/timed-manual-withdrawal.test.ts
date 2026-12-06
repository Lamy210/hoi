import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {startWar} from '../../src/engine/military/war';
import {planManualWithdrawal} from '../../src/engine/military/manualWithdrawal';
import {applyCommands} from '../../src/engine/core/command';
import {isCombatPresent,advanceMovementSlice} from '../../src/engine/systems/movement';
import {projectCombatFronts} from '../../src/engine/military/combatFrontProjection';
async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const u=w.units.find(x=>x.owner===w.playerCountry&&x.loc===w.prov.id.indexOf('JP-27'))!;
  const enemy=w.units.find(x=>x.owner!==u.owner)!;
  startWar(w,u.owner,enemy.owner,true);
  enemy.loc=u.loc;enemy.path=[];u.path=[];u.org=100;
  w.runtime.activeBattles.add(u.loc);
  const plan=planManualWithdrawal(w,u)!;expect(plan).not.toBeNull();
  return {e,w,u,enemy,plan};
}
describe('timed manual withdrawal',()=>{
  it('keeps a withdrawing division at the battle until arrival',async()=>{
    const {e,w,u,plan}=await fixture(),origin=u.loc;
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'withdrawUnits',p:{units:[u.id]}}])[0].ok).toBe(true);
    expect(u.loc).toBe(origin);expect(u.withdrawalTarget).toBe(plan.withdrawalTarget);
    expect(isCombatPresent(w,u)).toBe(true);
    expect(projectCombatFronts(w).find(x=>x.province===origin)?.defenders.engagedIds).toContain(u.id);
    const slice=Math.min(.25,u.segDays/2);
    advanceMovementSlice(w,u,slice);
    expect(u.loc).toBe(origin);expect(u.segProgress).toBeCloseTo(slice);
    expect(isCombatPresent(w,u)).toBe(true);
    expect(e.getUiSnapshot(0).units.find(x=>x.id===u.id)?.withdrawalTarget).toBe(plan.withdrawalTarget);
    const bytes=e.serialize();expect(e.loadFrom(bytes).ok).toBe(true);
    const restored=e.world.units.find(x=>x.id===u.id)!;
    expect(restored.withdrawalTarget).toBe(plan.withdrawalTarget);
    for(let j=0;j<Math.ceil(plan.segDays)+1&&restored.path.length;j++)advanceMovementSlice(e.world,restored,1);
    expect(restored.loc).toBe(plan.withdrawalTarget);expect(restored.withdrawalTarget).toBeUndefined();
  });
  it('cancels an unsafe destination without moving into enemy territory',async()=>{
    const {w,u,enemy,plan}=await fixture(),origin=u.loc;
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'withdrawUnits',p:{units:[u.id]}}])[0].ok).toBe(true);
    w.prov.controller[plan.withdrawalTarget]=enemy.owner;
    expect(advanceMovementSlice(w,u,1).usedDays).toBe(0);
    expect(u.loc).toBe(origin);expect(u.withdrawalTarget).toBeUndefined();expect(u.path).toEqual([]);
    expect(isCombatPresent(w,u)).toBe(true);
  });
  it('rejects an entire batch containing a foreign division',async()=>{
    const {w,u,enemy}=await fixture();
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'withdrawUnits',p:{units:[u.id,enemy.id]}}])[0].ok).toBe(false);
    expect(u.path).toEqual([]);expect(u.withdrawalTarget).toBeUndefined();
  });
});
