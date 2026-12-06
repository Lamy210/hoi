import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {startWar} from '../../src/engine/military/war';
import {findPath,isCombatPresent} from '../../src/engine/systems/movement';
import {chooseRetreatProvince} from '../../src/engine/systems/combat';
async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const u=w.units.find(x=>x.owner===w.playerCountry&&x.loc===w.prov.id.indexOf('JP-27'))!;
  const enemy=w.units.find(x=>x.owner!==u.owner)!;
  const route=findPath(w,u.loc,w.prov.id.indexOf('JP-04'),u.owner,false,true)!;
  expect(route.length).toBeGreaterThan(2);
  startWar(w,u.owner,enemy.owner,true);
  return {e,w,u,enemy,route};
}
describe('hourly occupation and timed forced withdrawal',()=>{
  it('occupies an undefended intermediate tile and resumes on a later hour',async()=>{
    const {e,w,u,enemy,route}=await fixture();
    const mid=route[1],owner=w.prov.owner[mid];
    w.prov.controller[mid]=enemy.owner;
    w.units=w.units.filter(x=>x===u||x.loc!==mid);
    u.path=route;u.segIdx=0;u.segProgress=0;u.segDays=1/24;
    e.stepHour();
    expect(w.tick).toBe(0);expect(u.loc).toBe(mid);
    expect(w.prov.controller[mid]).toBe(u.owner);expect(w.prov.owner[mid]).toBe(owner);
    expect(w.subdayBoundary).not.toContain(u.id);
    e.stepHour();
    expect(u.segProgress>0||u.loc!==mid).toBe(true);
  });
  it('starts a timed retreat on defeat without relocation or organization recovery',async()=>{
    const {e,w,u,enemy}=await fixture(),origin=u.loc;
    enemy.loc=origin;enemy.path=[];enemy.org=100;u.path=[];u.org=1;
    w.units=w.units.filter(x=>x===u||x===enemy||x.loc!==origin);
    const target=chooseRetreatProvince(w,u);expect(target).not.toBeNull();
    e.stepHour();
    expect(u.loc).toBe(origin);expect(u.withdrawalTarget).toBe(target);
    expect(u.org).toBeLessThanOrEqual(1);expect(isCombatPresent(w,u)).toBe(true);
    expect(u.path).toEqual([origin,target]);
    expect(w.runtime.activeBattles.has(origin)).toBe(true);
  });
});
