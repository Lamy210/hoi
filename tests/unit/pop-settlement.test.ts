import {describe,it,expect} from 'vitest';
import {createPopSettlement,settlePop,allocatePopJobs,summarizePop,encodePopSettlement,decodePopSettlement,type MonthlyRates} from '../../src/engine/core/popSettlement';
import {initializeCivilianCohorts,copyKey} from '../../src/engine/core/popCohorts';
const ctx={authorities:[{provinceId:'P',ownerId:'A',controllerId:'A'}],countryIds:['A']};
const rates:MonthlyRates={birthPpm:100000,deathPpm:{'0-14':0,'15-64':100000,'65+':0},agePpm:{'0-14':100000,'15-64':0,'65+':0}};
const setup=()=>createPopSettlement(initializeCivilianCohorts([{provinceId:'P',citizenshipId:'A',population:100,ageWeights:[2000,6000,2000],literacyBand:'basic'}]),[],ctx);
describe('candidate integrated POP settlement',()=>{
  it('settles monthly events, persists carry and prevents tick/month replay',()=>{
    const s=setup(),result=settlePop(s,{tick:1,monthly:{month:0,rates},personnel:[]},ctx);
    expect([result.births,result.naturalDeaths,result.aged,result.projection.total]).toEqual([6,6,2,100]);
    const encoded=encodePopSettlement(result.state,ctx);
    const loaded=decodePopSettlement(encoded,ctx);
    expect(encodePopSettlement(loaded,ctx)).toBe(encoded);
    expect(()=>settlePop(loaded,{tick:1,personnel:[]},ctx)).toThrow('nonmonotonic');
    expect(()=>settlePop(loaded,{tick:2,monthly:{month:0,rates},personnel:[]},ctx)).toThrow('nonconsecutive');
    expect(settlePop(loaded,{tick:2,monthly:{month:1,rates},personnel:[]},ctx)).toEqual(settlePop(result.state,{tick:2,monthly:{month:1,rates},personnel:[]},ctx));
    expect(s.lastTick).toBe(-1);
  });
  it('rejects combined withdrawal before spending demographic arrivals',()=>{
    const s=setup(),adult=copyKey(s.cohorts.find(c=>c.ageBand==='15-64')!);
    const before=encodePopSettlement(s,ctx);
    expect(()=>settlePop(s,{tick:1,monthly:{month:0,rates},personnel:[{kind:'reserve',eventId:'r',tick:1,count:55,from:adult,reservationId:'r',assignment:{kind:'unit',id:'U'}}]},ctx)).toThrow('combined POP opening stock overdraw');
    expect(encodePopSettlement(s,ctx)).toBe(before);
  });
  it('records military death, recovery and release without double counting',()=>{
    const s=setup(),adult=copyKey(s.cohorts.find(c=>c.ageBand==='15-64')!);
    const recruited=settlePop(s,{tick:1,personnel:[{kind:'reserve',eventId:'r',tick:1,count:20,from:adult,reservationId:'r',assignment:{kind:'unit',id:'U'}}]},ctx).state;
    const result=settlePop(recruited,{tick:2,personnel:[
      {kind:'death',eventId:'d',tick:2,count:3,fromReservationId:'r'},
      {kind:'transfer',eventId:'w',tick:2,count:4,fromReservationId:'r',reservationId:'w',assignment:{kind:'recovery',id:'U'}},
      {kind:'release',eventId:'l',tick:2,count:5,fromReservationId:'r',status:'reserve'}]},ctx);
    expect([result.militaryDeaths,result.released,result.transferred,result.projection.total]).toEqual([3,5,4,97]);
    expect(result.state.reservations.map(r=>r.count)).toEqual([8,4]);
    expect(summarizePop(result.state,ctx,'A').mobilized).toBe(12);
  });
  it('allocates jobs exclusively and reports ages and unemployment',()=>{
    const s=setup();
    const demand=[{countryId:'A',occupation:'industry' as const,count:50,priority:2},{countryId:'A',occupation:'agriculture' as const,count:20,priority:1}];
    const result=allocatePopJobs(s,ctx,demand);
    expect(result.allocations.map(d=>d.allocated)).toEqual([20,40]);
    expect(allocatePopJobs(s,ctx,[...demand].reverse())).toEqual(result);
    const report=summarizePop(result.state,ctx,'A');
    expect(report.ages).toEqual({'0-14':20,'15-64':60,'65+':20});
    expect([report.eligible,report.unemployed,report.unemployment]).toEqual([60,0,0]);
    expect(summarizePop(s,ctx,'A').unemployment).toBe(1);
    expect(()=>decodePopSettlement(encodePopSettlement(s,ctx).replace('"version":1','"version":2'),ctx)).toThrow('invalid POP checkpoint');
  });
});
