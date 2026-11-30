import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {applyCommands} from '../../src/engine/core/command';
import {manpowerBudgets,spendableManpower} from '../../src/engine/systems/population';
import {tickTraining} from '../../src/engine/systems/training';
import {reinforceIdleUnits} from '../../src/engine/systems/reinforcement';
import {hashWorld} from '../../src/engine/core/hash';
import {reconcileOwnedPopulation} from '../../src/engine/core/populationLedger';
import {CURRENT_RULESET_VERSION} from '../../src/engine/core/ruleset';

async function setup(){
  const e=await createTestEngine(),w=e.world,c=w.playerCountry,p=w.countries.capital[c];
  let seq=0;
  const issue=(type:string,params:Record<string,unknown>)=>applyCommands(w,[{issuer:'player',seq:++seq,type,p:params}])[0];
  w.countries.manpowerPool[c]=20000;
  w.countries.infEquipmentStock[c]=10000;w.countries.artEquipmentStock[c]=10000;
  // Leave the capital controlled so the province check succeeds while the
  // national mobilization capacity is insufficient.
  const shrink=()=>{
    for(let i=0;i<w.prov.count;i++)if(w.prov.owner[i]===c&&i!==p)w.prov.controller[i]=(c+1)%w.countries.count;
    w.prov.population[p]=1;
    reconcileOwnedPopulation(w);
  };
  return {e,w,c,p,issue,shrink};
}

describe('live spending gates for manpower',()=>{
  it('rejects createUnit and immediate training against stale pool without consuming stock',async()=>{
    const {w,c,p,issue,shrink}=await setup();
    shrink();
    const before=[w.countries.manpowerPool[c],w.countries.infEquipmentStock[c],w.countries.artEquipmentStock[c],w.units.length,w.trainingQueue.length];
    const hash=hashWorld(w);
    expect(spendableManpower(w,c)).toBe(0);
    expect(hashWorld(w)).toBe(hash);
    expect(issue('createUnit',{country:c,province:p}).reason).toBe('insufficientManpower');
    expect(issue('startTraining',{templateId:'light-v1',province:p}).reason).toBe('insufficientManpower');
    expect([w.countries.manpowerPool[c],w.countries.infEquipmentStock[c],w.countries.artEquipmentStock[c],w.units.length,w.trainingQueue.length]).toEqual(before);
  });
  it('cancels a reserved training order once but cannot recycle excess into another reservation',async()=>{
    const {w,c,p,issue,shrink}=await setup();
    expect(issue('startTraining',{templateId:'light-v1',province:p}).ok).toBe(true);
    const order=w.trainingQueue[0];
    const beforeInf=w.countries.infEquipmentStock[c],beforeArt=w.countries.artEquipmentStock[c];
    shrink();
    expect(issue('cancelTraining',{id:order.id}).ok).toBe(true);
    expect(w.countries.manpowerPool[c]).toBe(0);
    expect(w.countries.infEquipmentStock[c]).toBe(beforeInf+500);
    expect(w.countries.artEquipmentStock[c]).toBe(beforeArt+100);
    expect(issue('cancelTraining',{id:order.id}).ok).toBe(false);
    expect(issue('startTraining',{templateId:'light-v1',province:p}).reason).toBe('insufficientManpower');
  });
  it('holds queued orders after capacity loss and retains already reserved ready orders',async()=>{
    const {w,c,p,issue,shrink}=await setup();
    const queue=()=>issue('enqueueTraining',{templateId:'light-v1',province:p,priority:5,autoDeploy:false});
    expect(queue().ok).toBe(true);
    tickTraining(w);
    const booked=w.trainingQueue[0];
    expect(booked.status).toBe('training');
    expect(queue().ok).toBe(true);
    const waiting=w.trainingQueue[1];
    shrink();w.tick=booked.readyTick;
    tickTraining(w);
    expect(booked.status).toBe('ready');
    expect(waiting.status).toBe('queued');
    expect(w.countries.manpowerPool[c]).toBe(0);
    const before=manpowerBudgets(w)[c];
    expect(issue('deployTraining',{orderId:booked.id}).ok).toBe(true);
    const after=manpowerBudgets(w)[c];
    expect(after.deployed).toBeCloseTo(before.deployed+5000);
    expect(after.training).toBe(before.training-5000);
    expect(w.trainingQueue[0].id).toBe(waiting.id);
  });
  it('reconciles the queue before auto deployment so a reservation is not counted twice',async()=>{
    const {w,c,p,issue}=await setup();
    expect(issue('enqueueTraining',{templateId:'light-v1',province:p,priority:5,autoDeploy:true}).ok).toBe(true);
    tickTraining(w);
    const order=w.trainingQueue[0];
    w.countries.manpowerPool[c]=manpowerBudgets(w)[c].freeLimit;
    const before=w.countries.manpowerPool[c];
    w.tick=order.readyTick;
    tickTraining(w);
    expect(w.units.some(u=>u.id===order.id&&!u.destroyed)).toBe(true);
    expect(w.trainingQueue).toHaveLength(0);
    expect(w.countries.manpowerPool[c]).toBeCloseTo(before);
  });
  it('reinforcement cannot consume an over-cap pool after control loss',async()=>{
    const {w,c,p,shrink}=await setup();
    const unit=w.units.find(u=>u.owner===c&&!u.destroyed)!;
    unit.loc=p;unit.path=[];unit.encircled=false;
    unit.manpower=unit.maxManpower-100;
    shrink();
    const before=unit.manpower;
    reinforceIdleUnits(w,new Set());
    expect(unit.manpower).toBe(before);
    expect(w.countries.manpowerPool[c]).toBe(0);
  });
  it('rejects expansion refit with an over-cap pool',async()=>{
    const {w,c,p,issue,shrink}=await setup();
    expect(issue('createTemplate',{name:'Large',battalionIds:Array(25).fill('infantry-v1'),supportIds:[]}).ok).toBe(true);
    const t=w.customTemplates[0],unit=w.units.find(u=>u.owner===c&&!u.destroyed)!;
    unit.loc=p;unit.path=[];unit.encircled=false;
    shrink();
    const before=JSON.stringify([unit,w.countries.manpowerPool[c],w.countries.infEquipmentStock[c],w.countries.artEquipmentStock[c]]);
    expect(issue('refitUnit',{unitId:unit.id,templateId:t.templateId,revision:t.revision}).reason).toBe('insufficientManpower');
    expect(JSON.stringify([unit,w.countries.manpowerPool[c],w.countries.infEquipmentStock[c],w.countries.artEquipmentStock[c]])).toBe(before);
  });
  it('uses the new live ruleset for changed spending semantics',()=>{
    expect(CURRENT_RULESET_VERSION).not.toBe('orbis-live-5');
  });
});
