import {describe,it,expect} from 'vitest';
import {decode,encode} from '@msgpack/msgpack';
import {createTestEngine} from '../helpers';
import {hashWorld} from '../../src/engine/core/hash';
import {applyCommands} from '../../src/engine/core/command';
import {startWar} from '../../src/engine/military/war';
import {findPath,isCombatPresent} from '../../src/engine/systems/movement';
import {savePayloadChecksum,type SaveHeader} from '../../src/engine/save/serialize';
async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const u=w.units.find(x=>x.owner===w.playerCountry&&x.loc===w.prov.id.indexOf('JP-27'))!;
  const target=w.prov.id.indexOf('JP-04');
  expect(applyCommands(w,[{issuer:'player',seq:1,type:'travelUnits',p:{units:[u.id],target}}])[0].ok).toBe(true);
  return {e,w,u,target};
}
describe('subdaily movement clock',()=>{
  it('advances committed movement without day advancement and preserves intermediate saves',async()=>{
    const {e,w,u}=await fixture(),id=u.id,loc=u.loc;
    const date=e.getUiSnapshot(0).dateStr;
    u.segDays=2;
    e.stepHour();expect(w.tick).toBe(0);expect(w.hourOfDay).toBe(1);
    expect(u.loc).toBe(loc);expect(u.segProgress).toBeCloseTo(1/24,10);
    expect(e.getUiSnapshot(0)).toMatchObject({hourOfDay:1,dateStr:date});
    const bytes=e.serialize(),before=hashWorld(w);
    const other=await createTestEngine();
    expect(other.loadFrom(bytes).ok).toBe(true);expect(hashWorld(other.world)).toBe(before);
    e.stepHour();other.stepHour();expect(hashWorld(other.world)).toBe(hashWorld(w));
    expect(other.world.units.find(x=>x.id===id)?.segProgress).toBeCloseTo(2/24,10);
    const malformed=decode(bytes) as {header:SaveHeader;stores:Record<string,unknown>;payloadChecksum:number};
    malformed.stores.hourOfDay=24;malformed.payloadChecksum=savePayloadChecksum(malformed.header,malformed.stores);
    expect(other.loadFrom(encode(malformed)).ok).toBe(false);
  });
  it('runs ordinary commands and daily systems only at midnight',async()=>{
    const {e,w,u}=await fixture();
    u.segDays=10;
    e.queuePlayerCommand(2,'haltUnits',{units:[u.id]});
    for(let hour=1;hour<=23;hour++){e.stepHour();expect(w.tick).toBe(0);expect(w.hourOfDay).toBe(hour);}
    expect(w.commandWatermarks.player).toBe(1);
    expect(w.runtime.commandsSinceLastTick).toHaveLength(1);
    expect(u.segProgress).toBeCloseTo(23/24,8);
    e.stepHour();
    expect(w.tick).toBe(1);expect(w.hourOfDay).toBe(0);
    expect(w.commandWatermarks.player).toBe(2);
    expect(w.runtime.commandsSinceLastTick).toHaveLength(0);
    expect(u.segProgress).toBeCloseTo(1,8);
  });
  it('day step from a partial day consumes only the remaining time',async()=>{
    const {e,w,u}=await fixture();
    u.segDays=10;
    for(let j=0;j<6;j++)e.stepHour();
    e.stepTick();
    expect(w.tick).toBe(1);expect(w.hourOfDay).toBe(0);
    expect(u.segProgress).toBeCloseTo(1,8);
    expect(w.subdayTravelled).toEqual([]);expect(w.subdayBoundary).toEqual([]);
  });
  it('holds a contested intermediate arrival in combat presence',async()=>{
    const {e,w,u,target}=await fixture();
    const enemy=w.units.find(x=>x.owner!==u.owner)!;
    const route=findPath(w,u.loc,target,u.owner,false,true)!;
    expect(route.length).toBeGreaterThan(2);
    startWar(w,u.owner,enemy.owner,true);
    u.path=route;u.segIdx=0;u.segProgress=0;u.segDays=1/24;
    const mid=route[1];w.prov.controller[mid]=enemy.owner;
    enemy.loc=mid;enemy.path=[];enemy.org=100;u.org=100;
    w.units=w.units.filter(x=>x===u||x===enemy||x.loc!==mid);
    e.stepHour();expect(u.loc).toBe(mid);expect(w.subdayBoundary).toContain(u.id);
    expect(isCombatPresent(w,u)).toBe(true);
    e.stepHour();expect(u.loc).toBe(mid);expect(u.segProgress).toBe(0);
  });
});
