import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {planSynchronizedTravel} from '../../src/engine/military/synchronizedTravel';
import {previewMovement,activeMovementEstimate} from '../../src/engine/military/movementPreview';
import {applyCommands} from '../../src/engine/core/command';
import {tickMovement} from '../../src/engine/systems/movement';
import {startWar} from '../../src/engine/military/war';
async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const own=w.units.filter(u=>u.owner===w.playerCountry);
  const a=own[0],b=own[1];a.loc=w.prov.id.indexOf('JP-27');b.loc=w.prov.id.indexOf('JP-13');
  const target=w.prov.id.indexOf('JP-04'),ids=[a.id,b.id];
  const plan=planSynchronizedTravel(w,ids,target);
  expect(plan.reason).toBeNull();expect(plan.units.some(x=>x.waitDays>0)).toBe(true);
  return {e,w,ids,target,plan};
}
describe('synchronized travel',()=>{
  it('previews, commits and arrives on one frozen-condition day',async()=>{
    const {e,w,ids,target,plan}=await fixture();
    const before=e.serialize(),p=previewMovement(w,ids,target,true);
    expect(p.reason).toBeNull();expect(p.units.every(x=>x.days===plan.days)).toBe(true);
    expect(e.serialize()).toEqual(before);
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'syncTravelUnits',p:{units:ids,target}}])[0].ok).toBe(true);
    expect(ids.map(id=>activeMovementEstimate(w,w.units.find(u=>u.id===id)!)?.days)).toEqual([plan.days,plan.days]);
    const bytes=e.serialize();expect(e.loadFrom(bytes).ok).toBe(true);
    const arrivals=new Map<number,number>();
    for(let day=1;day<=plan.days;day++){
      e.world.tick++;tickMovement(e.world);
      for(const id of ids)if(!arrivals.has(id)&&e.world.units.find(u=>u.id===id)!.loc===target)arrivals.set(id,day);
    }
    expect([...arrivals.values()]).toEqual([plan.days,plan.days]);
  });
  it('cancels wait on halt and rejects foreign or wartime groups',async()=>{
    const {w,ids,target}=await fixture();
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'syncTravelUnits',p:{units:ids,target}}])[0].ok).toBe(true);
    const waiter=w.units.find(u=>ids.includes(u.id)&&u.departureTick!==undefined)!;
    expect(applyCommands(w,[{issuer:'player',seq:2,type:'haltUnits',p:{units:[waiter.id]}}])[0].ok).toBe(true);
    expect(waiter.departureTick).toBeUndefined();expect(waiter.path).toEqual([]);
    const foreign=w.units.find(u=>u.owner!==w.playerCountry)!;
    expect(planSynchronizedTravel(w,[waiter.id,foreign.id],target).reason).toBe('notYourUnit');
    startWar(w,w.playerCountry,foreign.owner,true);
    expect(planSynchronizedTravel(w,ids,target).reason).toBe('syncRequiresPeace');
  });
});
