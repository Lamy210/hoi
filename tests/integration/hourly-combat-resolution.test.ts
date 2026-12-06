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
    const reserves=w.units.filter(u=>u.owner===own.owner&&u.id!==own.id).slice(0,4);
    expect(reserves.length).toBeGreaterThan(0);
    w.prov.terrain[tile]=2;
    for(const u of reserves){u.loc=tile;u.path=[];u.org=100;}
    // The existing selector uses readiness then priority/id, so a depleted
    // front can be replaced by another ready division on a later pulse.
    const before=projectCombatFronts(w).find(x=>x.province===tile)!;
    if(before.defenders.reserveIds.length){
      const first=w.units.find(x=>x.id===before.defenders.engagedIds[0])!;
      first.org=1;
      const after=projectCombatFronts(w).find(x=>x.province===tile)!;
      expect(after.defenders.reserveIds).toContain(first.id);
      const entering=w.units.find(x=>x.id===after.defenders.engagedIds.find(id=>before.defenders.reserveIds.includes(id)))!;
      expect(entering).toBeDefined();
      const prior=entering.exp;
      e.stepHour();expect(entering.exp).toBeGreaterThan(prior);
    }else{
      e.stepHour();expect(enemy.org).toBeLessThan(100);
    }
  });
});
