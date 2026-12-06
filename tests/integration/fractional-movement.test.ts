import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {findPath,advanceMovementSlice,segmentDays,tickMovement} from '../../src/engine/systems/movement';
import {startWar} from '../../src/engine/military/war';
import {estimateMovementDays} from '../../src/engine/military/movementPreview';

async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const u=w.units.find(u=>u.owner===w.playerCountry&&u.loc===w.prov.id.indexOf('JP-27'))!;
  const route=findPath(w,u.loc,w.prov.id.indexOf('JP-04'),u.owner,false)!;
  expect(route.length).toBeGreaterThan(2);
  u.path=route;u.segIdx=0;u.segProgress=0;u.segDays=.25;
  return {e,w,u,route};
}
describe('fractional movement budget',()=>{
  it('carries unused time into the next peaceful segment',async()=>{
    const {w,u,route}=await fixture();
    const second=segmentDays(w,route[1],route[2],u);
    const delta=.25+Math.min(.1,second/2);
    const result=advanceMovementSlice(w,u,delta);
    expect(u.loc).toBe(route[1]);
    expect(u.segProgress).toBeCloseTo(delta-.25,9);
    expect(result.usedDays).toBeCloseTo(delta,9);
    expect(result.combatBoundary).toBe(false);
  });
  it('24 hourly slices match one day for a frozen peaceful route',async()=>{
    const a=await fixture(),b=await fixture();
    tickMovement(a.w);
    for(let hour=0;hour<24;hour++)advanceMovementSlice(b.w,b.u,1/24);
    expect(b.u.loc).toBe(a.u.loc);
    expect(b.u.segIdx).toBe(a.u.segIdx);
    expect(b.u.path).toEqual(a.u.path);
    expect(b.u.segProgress).toBeCloseTo(a.u.segProgress,8);
  });
  it('ETA matches completion and fractional progress survives save/load',async()=>{
    const {e,w,u}=await fixture();
    const expected=estimateMovementDays(w,u,u)!;
    tickMovement(w);
    const progress=u.segProgress,id=u.id;
    const bytes=e.serialize();expect(e.loadFrom(bytes).ok).toBe(true);
    const restored=e.world.units.find(x=>x.id===id)!;
    expect(restored.segProgress).toBeCloseTo(progress,9);
    let days=1;
    while(restored.path.length&&days<=expected){tickMovement(e.world);days++;}
    expect(restored.path).toEqual([]);expect(days).toBe(expected);
  });
  it('does not skip intermediate combat checks during war, even in friendly territory',async()=>{
    const {w,u,route}=await fixture();
    const enemy=w.countries.alive.findIndex((alive,i)=>alive&&i!==u.owner);
    startWar(w,u.owner,enemy,false);
    const result=advanceMovementSlice(w,u,1);
    expect(u.loc).toBe(route[1]);expect(u.segProgress).toBe(0);
    expect(result.combatBoundary).toBe(true);
    expect(result.usedDays).toBeCloseTo(.25,9);
  });
  it('rejects invalid budgets without advancing',async()=>{
    const {w,u}=await fixture(),before=structuredClone(u);
    for(const dt of [-1,2,NaN,Infinity])expect(()=>advanceMovementSlice(w,u,dt)).toThrow('invalid movement time budget');
    expect(u).toEqual(before);
  });
});
