import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {applyCommands} from '../../src/engine/core/command';
import {planSpecialTravel} from '../../src/engine/military/specialTravel';
import {previewMovement} from '../../src/engine/military/movementPreview';
import {advanceMovementSlice,segmentDays,REDEPLOY_SPEED_MULTIPLIER,REDEPLOY_ORG_COST} from '../../src/engine/systems/movement';
import {startWar} from '../../src/engine/military/war';
async function fixture(){
  const e=await createTestEngine(),w=e.world;
  const units=w.units.filter(u=>u.owner===w.playerCountry).slice(0,2);
  expect(units).toHaveLength(2);
  const origin=w.prov.id.indexOf('JP-27');
  for(const u of units){u.loc=origin;u.path=[];u.org=100;}
  const target=w.adj.targets.slice(w.adj.offsets[origin],w.adj.offsets[origin+1]).find((p,j)=>w.prov.controller[p]===w.playerCountry&&!w.adj.strait[w.adj.offsets[origin]+j])!;
  expect(target).toBeDefined();
  return {e,w,units,origin,target};
}
describe('formation pace and infrastructure redeployment',()=>{
  it('commits identical segment duration and same hourly arrival for a formation',async()=>{
    const {e,w,units,target}=await fixture(),ids=units.map(u=>u.id);
    const p=previewMovement(w,ids,target,false,'paced');
    expect(p.reason).toBeNull();expect(p.units[0].hourly).toEqual(p.units[1].hourly);
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'paceTravelUnits',p:{units:ids,target}}])[0].ok).toBe(true);
    expect(units[0].segDays).toBeCloseTo(units[1].segDays,10);
    expect(units.every(u=>u.travelMode==='paced')).toBe(true);
    const saved=e.serialize(),other=await createTestEngine();expect(other.loadFrom(saved).ok).toBe(true);
    const arrivals:number[]=[];
    for(let hour=1;hour<=p.units[0].hourly!.hours;hour++){
      for(const u of units)if(u.path.length){advanceMovementSlice(w,u,1/24);if(!u.path.length)arrivals.push(hour);}
    }
    expect(arrivals).toEqual([p.units[0].hourly!.hours,p.units[0].hourly!.hours]);
    expect(units.every(u=>u.travelMode===undefined&&u.travelSpeedCap===undefined)).toBe(true);
  });
  it('redeploys only on own infrastructure, charges readiness and cancels on lost access',async()=>{
    const {w,units,origin,target}=await fixture(),u=units[0];
    w.prov.infra[origin]=w.prov.infra[target]=3;
    const ordinary=segmentDays(w,origin,target,u);
    const plan=planSpecialTravel(w,[u.id],target,'redeploy');
    expect(plan.reason).toBeNull();expect(plan.units[0].plan.segDays).toBeCloseTo(ordinary/REDEPLOY_SPEED_MULTIPLIER,10);
    expect(applyCommands(w,[{issuer:'player',seq:1,type:'redeployUnits',p:{units:[u.id],target}}])[0].ok).toBe(true);
    expect(u.org).toBe(100-REDEPLOY_ORG_COST);expect(u.loc).toBe(origin);
    w.prov.infra[target]=0;
    advanceMovementSlice(w,u,1/24);
    expect(u.loc).toBe(origin);expect(u.path).toEqual([]);expect(u.travelMode).toBeUndefined();
    expect(planSpecialTravel(w,[u.id],target,'redeploy').reason).toBe('noPath');
  });
  it('rejects wartime special orders',async()=>{
    const {w,units,target}=await fixture();
    startWar(w,w.playerCountry,w.units.find(u=>u.owner!==w.playerCountry)!.owner,true);
    expect(planSpecialTravel(w,units.map(u=>u.id),target,'paced').reason).toBe('syncRequiresPeace');
    expect(planSpecialTravel(w,[units[0].id],target,'redeploy').reason).toBe('syncRequiresPeace');
  });
});
