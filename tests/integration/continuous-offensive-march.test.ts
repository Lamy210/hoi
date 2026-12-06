import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {startWar,endWar} from '../../src/engine/military/war';
import {findPath,awaitingHostileOccupation,advanceMovementSlice,planOffensiveMarch} from '../../src/engine/systems/movement';
import {applyCommands} from '../../src/engine/core/command';
import {getSystems} from '../../src/engine/core/scheduler';
import {previewMovement,activeMovementEstimate} from '../../src/engine/military/movementPreview';
import {projectCombatFronts} from '../../src/engine/military/combatFrontProjection';
async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const u=w.units.find(u=>u.owner===w.playerCountry&&u.loc===w.prov.id.indexOf('JP-27'))!;
  const enemy=w.units.find(x=>x.owner!==u.owner)!;
  const route=findPath(w,u.loc,w.prov.id.indexOf('JP-04'),u.owner,false,true)!;
  expect(route.length).toBeGreaterThan(2);
  const target=route.at(-1)!;
  startWar(w,u.owner,enemy.owner,true);
  w.prov.controller[route[route.length-2]]=enemy.owner;w.prov.controller[target]=enemy.owner;
  const plan=planOffensiveMarch(w,u,target)!;expect(plan.path.length).toBeGreaterThan(2);
  return {e,w,u,enemy,target,plan};
}
describe('continuous land offensive',()=>{
  it('previews and commits the same route without changing state on preview',async()=>{
    const {e,w,u,target,plan}=await fixture(),before=e.serialize();
    const p=previewMovement(w,[u.id],target);
    expect(p.reason).toBeNull();expect(p.kind).toBe('attackMarchUnits');
    expect(p.units[0].route).toEqual(plan.path);expect(e.serialize()).toEqual(before);
    expect(applyCommands(w,[{issuer:'player',seq:1,type:p.kind,p:{units:[u.id],target}}])[0].ok).toBe(true);
    expect(u.path).toEqual(plan.path);expect(u.manualHold).toBe(true);
  });
  it('halts at intermediate hostile province, joins combat and resumes after occupation',async()=>{
    const {e,w,u,enemy,target,plan}=await fixture();
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'attackMarchUnits',p:{units:[u.id],target}}])[0].ok).toBe(true);
    const i=plan.path.length-3,mid=plan.path[i+1];
    u.loc=plan.path[i];u.segIdx=i;u.segProgress=0;u.segDays=.25;
    w.prov.controller[mid]=enemy.owner;
    enemy.loc=mid;enemy.path=[];enemy.org=100;u.org=100;
    w.units=w.units.filter(x=>x===u||x===enemy||x.loc!==mid);
    expect(advanceMovementSlice(w,u,1).combatBoundary).toBe(true);expect(u.loc).toBe(mid);
    expect(u.path.at(-1)).toBe(target);expect(awaitingHostileOccupation(w,u)).toBe(true);
    expect(advanceMovementSlice(w,u,1).usedDays).toBe(0);
    expect(activeMovementEstimate(w,u)).toBeNull();
    expect(projectCombatFronts(w).find(f=>f.province===mid)?.attackers.engagedIds).toContain(u.id);
    expect(e.getUiSnapshot(0).units.find(x=>x.id===u.id)?.awaitingOccupation).toBe(true);
    const combat=getSystems().find(s=>s.name==='combat')!;
    combat.fn(w);
    expect(u.loc).toBe(mid);expect(u.org).toBeLessThan(100);
    expect(w.prov.controller[mid]).toBe(enemy.owner);
    enemy.destroyed=true;
    combat.fn(w);
    expect(w.prov.controller[mid]).toBe(u.owner);expect(u.loc).toBe(mid);
    expect(awaitingHostileOccupation(w,u)).toBe(false);
    expect(advanceMovementSlice(w,u,1).usedDays).toBeGreaterThan(0);
  });
  it('occupies an undefended objective, preserves legal owner and restores control on white peace',async()=>{
    const {w,u,enemy,target,plan}=await fixture();
    const origin=plan.path.at(-2)!;
    // Synthetic controlled objective: legal enemy owner, friendly staging tile.
    w.prov.controller[origin]=u.owner;
    w.prov.owner[target]=enemy.owner;w.prov.controller[target]=enemy.owner;
    u.loc=origin;u.path=[origin,target];u.segIdx=0;u.segProgress=0;u.segDays=.25;u.org=100;
    w.units=w.units.filter(x=>x===u||x.loc!==target);
    const combat=getSystems().find(s=>s.name==='combat')!;
    combat.fn(w);
    expect(u.loc).toBe(target);expect(w.prov.owner[target]).toBe(enemy.owner);
    expect(w.prov.controller[target]).toBe(u.owner);
    const war=w.wars.find(x=>x.status!=='ended'&&x.aggressor===u.owner&&x.defender===enemy.owner)!;
    expect(war).toBeDefined();
    endWar(w,war,'white');
    expect(w.prov.owner[target]).toBe(enemy.owner);
    expect(w.prov.controller[target]).toBe(enemy.owner);
  });
  it('rejects foreign selections and refuses new hostile routes after peace',async()=>{
    const {w,u,enemy,target}=await fixture(),before=u.path.slice();
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'attackMarchUnits',p:{units:[u.id,enemy.id],target}}])[0].ok).toBe(false);
    expect(u.path).toEqual(before);
    w.wars=[];expect(planOffensiveMarch(w,u,target)).toBeNull();
  });
});
