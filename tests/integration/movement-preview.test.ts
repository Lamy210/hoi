import {findPath,advanceMovementSlice} from '../../src/engine/systems/movement';
import {startWar} from '../../src/engine/military/war';
import {describe,expect,it} from 'vitest';
import {createTestEngine} from '../helpers';
import {previewMovement,estimateMovementDays,activeMovementEstimate,estimateMovementHours} from '../../src/engine/military/movementPreview';
import {applyCommands} from '../../src/engine/core/command';
import {tickMovement,segmentDays} from '../../src/engine/systems/movement';
describe('read-only movement ETA',()=>{
  it('matches actual command route and frozen continuous peaceful travel',async()=>{
    const e=await createTestEngine(),w=e.world;
    const unit=w.units.find(u=>u.owner===w.playerCountry&&u.loc===w.prov.id.indexOf('JP-27'))!;
    const target=w.prov.id.indexOf('JP-04');
    const before=e.serialize();
    const p=previewMovement(w,[unit.id],target);
    expect(p.reason).toBeNull();expect(p.units[0].days).toBeGreaterThan(0);
    expect(e.serialize()).toEqual(before);
    expect(applyCommands(w,[{issuer:'player',seq:1,type:p.kind,p:{units:[unit.id],target}}])[0].ok).toBe(true);
    expect(unit.path).toEqual(p.units[0].route);
    let days=0;
    while(unit.path.length&&days<p.units[0].days+1){tickMovement(w);days++;}
    expect(unit.loc).toBe(target);expect(days).toBe(p.units[0].days);
  });
  it('projects remaining committed ETA and withholds it for encircled divisions',async()=>{
    const e=await createTestEngine(),w=e.world;
    const u=w.units.find(u=>u.owner===w.playerCountry&&u.loc===w.prov.id.indexOf('JP-27'))!;
    const target=w.prov.id.indexOf('JP-04');
    const p=previewMovement(w,[u.id],target);
    expect(p.reason).toBeNull();
    expect(applyCommands(w,[{issuer:'player',seq:1,type:p.kind,p:{units:[u.id],target}}])[0].ok).toBe(true);
    expect(activeMovementEstimate(w,u)?.days).toBe(p.units[0].days);
    expect(e.getUiSnapshot(0).units.find(x=>x.id===u.id)?.movementEta?.days).toBe(p.units[0].days);
    tickMovement(w);
    expect(activeMovementEstimate(w,u)?.days).toBe(p.units[0].days-1);
    u.encircled=true;
    expect(activeMovementEstimate(w,u)).toBeNull();
  });
  it('rejects foreign and duplicate selections without mutation',async()=>{
    const e=await createTestEngine(),w=e.world;
    const foreign=w.units.find(u=>u.owner!==w.playerCountry)!;
    const target=w.prov.id.indexOf('JP-04');
    const before=e.serialize();
    expect(previewMovement(w,[foreign.id],target).reason).toBe('notYourUnit');
    expect(previewMovement(w,[foreign.id,foreign.id],target).reason).toBe('badParams');
    expect(e.serialize()).toEqual(before);
  });
  it('conserves fractional time over consecutive peaceful edges',async()=>{
    const e=await createTestEngine(),w=e.world;
    const unit=w.units.find(u=>u.owner===w.playerCountry&&u.loc===w.prov.id.indexOf('JP-27'))!;
    const p=previewMovement(w,[unit.id],w.prov.id.indexOf('JP-04'));
    expect(p.reason).toBeNull();
    const route=p.units[0].route;
    expect(route.length).toBeGreaterThan(1);
    const days=estimateMovementDays(w,unit,{path:route,segIdx:0,segProgress:0.5,segDays:1.6});
    const rest=route.slice(1,-1).reduce((n,from,i)=>n+segmentDays(w,from,route[i+2],unit),0);
    expect(days).toBe(Math.max(1,Math.ceil(1.1+rest-1e-10)));
  });
});

describe('hourly forecast',()=>{
  it('counts remaining hours from a partial day and matches actual movement',async()=>{
    const e=await createTestEngine(),w=e.world;
    const u=w.units.find(u=>u.owner===w.playerCountry&&u.loc===w.prov.id.indexOf('JP-27'))!;
    const route=findPath(w,u.loc,w.prov.id.indexOf('JP-04'),u.owner,false)!;
    u.path=route.slice(0,2);u.segIdx=0;u.segProgress=0;u.segDays=.25;
    w.hourOfDay=20;
    const before=e.serialize(),eta=estimateMovementHours(w,u,u)!;
    expect(eta.hours).toBe(6);expect(eta.arrivalDateTime.endsWith('02:00')).toBe(true);
    expect(e.serialize()).toEqual(before);
    for(let j=0;j<6;j++)advanceMovementSlice(w,u,1/24);
    expect(u.path).toEqual([]);expect(u.loc).toBe(route[1]);
  });
  it('accounts for an absolute departure day without double-counting elapsed hours',async()=>{
    const e=await createTestEngine(),w=e.world;
    const u=w.units.find(x=>x.owner===w.playerCountry&&x.loc===w.prov.id.indexOf('JP-27'))!;
    const route=findPath(w,u.loc,w.prov.id.indexOf('JP-04'),u.owner,false)!;
    u.path=route.slice(0,2);u.segIdx=0;u.segProgress=0;u.segDays=.25;
    w.hourOfDay=12;u.departureTick=w.tick+1;
    expect(activeMovementEstimate(w,u)?.hourly?.hours).toBe(18);
    expect(activeMovementEstimate(w,u)?.hourly?.arrivalDateTime.endsWith('06:00')).toBe(true);
  });
  it('holds onward wartime movement until midnight and withholds ETA at an unresolved boundary',async()=>{
    const e=await createTestEngine(),w=e.world;
    const u=w.units.find(x=>x.owner===w.playerCountry&&x.loc===w.prov.id.indexOf('JP-27'))!;
    const route=findPath(w,u.loc,w.prov.id.indexOf('JP-04'),u.owner,false)!;
    expect(route.length).toBeGreaterThan(2);
    startWar(w,u.owner,w.units.find(x=>x.owner!==u.owner)!.owner,true);
    u.path=route.slice(0,3);u.segIdx=0;u.segProgress=0;u.segDays=.25;w.hourOfDay=8;
    const secondHours=Math.max(1,Math.ceil(segmentDays(w,route[1],route[2],u)*24-24e-10));
    expect(estimateMovementHours(w,u,u)?.hours).toBe(16+secondHours);
    w.subdayBoundary=[u.id];w.subdayTravelled=[u.id];
    expect(activeMovementEstimate(w,u)).toBeNull();
  });
});
