import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {startWar} from '../../src/engine/military/war';
import {hashWorld} from '../../src/engine/core/hash';
import {projectCombatFronts} from '../../src/engine/military/combatFrontProjection';
async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const own=w.units.find(x=>x.owner===w.playerCountry)!;
  const enemy=w.units.find(x=>x.owner!==w.playerCountry)!;
  startWar(w,own.owner,enemy.owner,true);
  const tile=own.loc;
  enemy.loc=tile;enemy.path=[];own.path=[];own.org=100;enemy.org=100;
  w.units=w.units.filter(u=>u===own||u===enemy||u.loc!==tile);
  return {e,w,own,enemy,tile};
}
describe('hourly combat resolution',()=>{
  it('commits scaled losses and experience before midnight',async()=>{
    const {e,w,own,enemy,tile}=await fixture();
    const mp=own.manpower,exp=own.exp;
    e.stepHour();
    expect(w.tick).toBe(0);expect(w.hourOfDay).toBe(1);
    expect(own.org).toBeLessThan(100);expect(own.org).toBeGreaterThan(98);
    expect(own.manpower).toBeLessThan(mp);
    expect(own.exp-exp).toBeCloseTo(.005/24,8);
    expect(enemy.org).toBeLessThan(100);
    expect(w.runtime.activeBattles.has(tile)).toBe(true);
    expect(w.subdayEngaged).toContain(own.id);
    expect(projectCombatFronts(w)[0].defenders.engagedIds).toContain(own.id);
    const bytes=e.serialize(),other=await createTestEngine();
    expect(other.loadFrom(bytes).ok).toBe(true);
    expect(hashWorld(other.world)).toBe(hashWorld(w));
    expect(other.world.runtime.activeBattles.has(tile)).toBe(true);
    e.stepHour();other.stepHour();
    expect(hashWorld(other.world)).toBe(hashWorld(w));
  });
  it('does not charge a second full day of combat after 23 hourly pulses',async()=>{
    const {e,w,own}=await fixture(),exp=own.exp;
    for(let j=0;j<23;j++)e.stepHour();
    expect(own.exp-exp).toBeCloseTo(.005*23/24,8);
    e.stepHour();
    expect(w.tick).toBe(1);expect(w.hourOfDay).toBe(0);
    expect(own.exp-exp).toBeCloseTo(.005,8);
    expect(w.subdayEngaged).toEqual([]);
  });
  it('reselects combat frontage after a front unit loses readiness',async()=>{
    const {e,w,own,enemy,tile}=await fixture();
    w.prov.terrain[tile]=2; // four standard 20-width divisions
    // Synthetic frontage fixture with five identical defenders and one attacker.
    // This test must actually exercise a reserve, never pass on a no-reserve branch.
    const defenders=[own,...Array.from({length:4},()=>({
      ...structuredClone(own),id:w.nextUnitId++,commanderId:-1,
    }))];
    w.units=[...defenders,enemy];
    const before=projectCombatFronts(w).find(x=>x.province===tile)!;
    expect(before.defenders.engagedIds).toHaveLength(4);
    expect(before.defenders.reserveIds).toHaveLength(1);
    const first=w.units.find(x=>x.id===before.defenders.engagedIds[0])!;
    const entering=w.units.find(x=>x.id===before.defenders.reserveIds[0])!;
    first.org=1;
    const after=projectCombatFronts(w).find(x=>x.province===tile)!;
    expect(after.defenders.reserveIds).toContain(first.id);
    expect(after.defenders.engagedIds).toContain(entering.id);
    const prior=entering.exp,previousFirst=first.exp;
    e.stepHour();
    expect(entering.exp).toBeCloseTo(prior+.005/24,8);
    expect(first.exp).toBe(previousFirst);
    expect(w.subdayEngaged).toContain(entering.id);
    expect(w.subdayEngaged).not.toContain(first.id);
  });
});
