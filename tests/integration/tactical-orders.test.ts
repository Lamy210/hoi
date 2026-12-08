import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {commitTacticalOrders} from '../../src/engine/core/tacticalOrders';
import {planTravelWaypoint} from '../../src/engine/systems/movement';
describe('paused tactical orders and waypoint append',()=>{
  it('commits a route without changing date, position or progress, then appends a waypoint',async()=>{
    const e=await createTestEngine(),w=e.world;
    const u=w.units.find(u=>u.owner===w.playerCountry&&u.loc===w.prov.id.indexOf('JP-27'))!;
    const first=w.prov.id.indexOf('JP-13'),second=w.prov.id.indexOf('JP-04'),tick=w.tick,loc=u.loc;
    e.queuePlayerCommand(1,'travelUnits',{units:[u.id],target:first});
    expect(commitTacticalOrders(w)).toBe(1);
    expect(w.tick).toBe(tick);expect(u.loc).toBe(loc);expect(u.segProgress).toBe(0);expect(u.path.at(-1)).toBe(first);
    const initial=u.path.slice(),duration=u.segDays;
    const plan=planTravelWaypoint(w,u,second)!;
    expect(plan.path.slice(0,initial.length)).toEqual(initial);
    e.queuePlayerCommand(2,'appendTravelWaypoint',{units:[u.id],target:second});
    expect(commitTacticalOrders(w)).toBe(1);
    expect(u.path).toEqual(plan.path);expect(u.path.at(-1)).toBe(second);expect(u.segDays).toBe(duration);
    expect(w.tick).toBe(tick);expect(w.commandWatermarks.player).toBe(2);
    const bytes=e.serialize();expect(e.loadFrom(bytes).ok).toBe(true);
    expect(e.world.units.find(x=>x.id===u.id)?.path).toEqual(plan.path);
  });
  it('does not reorder mixed economic and tactical commands',async()=>{
    const e=await createTestEngine(),w=e.world;
    e.queuePlayerCommand(1,'setTaxRate',{rate:.35});
    e.queuePlayerCommand(2,'haltUnits',{units:[w.units.find(u=>u.owner===w.playerCountry)!.id]});
    const before=e.serialize();
    expect(()=>commitTacticalOrders(w)).toThrow('Non-tactical');
    expect(e.serialize()).toEqual(before);
  });
  it('rejects foreign batch atomically and consumes rejected sequence once',async()=>{
    const e=await createTestEngine(),w=e.world;
    const own=w.units.find(u=>u.owner===w.playerCountry)!,foreign=w.units.find(u=>u.owner!==w.playerCountry)!;
    const before=own.path.slice();
    e.queuePlayerCommand(1,'appendTravelWaypoint',{units:[own.id,foreign.id],target:w.prov.id.indexOf('JP-04')});
    expect(commitTacticalOrders(w)).toBe(1);expect(own.path).toEqual(before);
    expect(w.commandWatermarks.player).toBe(1);expect(w.journal.at(-1)?.ok).toBe(false);
    expect(commitTacticalOrders(w)).toBe(0);
  });
});
