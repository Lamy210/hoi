import {describe,it,expect} from 'vitest';
import {applyPersonnelBatch,assertPersonnelReservations,type PersonnelOperation,type PersonnelReservation} from '../../src/engine/core/popPersonnel';
import type {CohortKey,PopCohort} from '../../src/engine/core/popCohorts';
const adult:CohortKey={provinceId:'P1',citizenshipId:'A',ageBand:'15-64',occupation:'industry',status:'civilian',residenceStatus:'resident',literacyBand:'basic'};
const rows:PopCohort[]=[{...adult,count:100}];
const reserve=(eventId:string,reservationId:string,count:number):PersonnelOperation=>({eventId,tick:1,kind:'reserve',from:adult,reservationId,assignment:{kind:'training',id:'T1'},count});
const train=()=>applyPersonnelBatch(rows,[],[reserve('a','r1',40)],1);
const deploy=()=>{
  const t=train();
  return applyPersonnelBatch(t.cohorts,t.reservations,[{eventId:'d',tick:2,kind:'transfer',fromReservationId:'r1',reservationId:'r2',assignment:{kind:'unit',id:'U1'},count:40}],2);
};
describe('integer personnel reservation batches',()=>{
  it('reserves and deploys exact people, never creates population or loses origin',()=>{
    const t=train(),d=deploy();
    expect(t.populationAfter).toBe(100);expect(t.reservations).toHaveLength(1);
    expect(t.cohorts.find(x=>x.status==='civilian')?.count).toBe(60);
    expect(d.reservations).toEqual([{id:'r2',cohort:{...adult,status:'deployed'},assignment:{kind:'unit',id:'U1'},count:40}]);
    expect(d.populationBefore).toBe(100);expect(d.populationAfter).toBe(100);
    expect(d.cohorts.find(x=>x.status==='deployed')?.count).toBe(40);
    expect(rows).toEqual([{...adult,count:100}]);
  });
  it('splits deployed personnel into survivors, recovery, captivity and confirmed deaths',()=>{
    const d=deploy(),events:PersonnelOperation[]=[
      {eventId:'w',tick:3,kind:'transfer',fromReservationId:'r2',reservationId:'r3',assignment:{kind:'recovery',id:'H1'},count:8},
      {eventId:'p',tick:3,kind:'transfer',fromReservationId:'r2',reservationId:'r4',assignment:{kind:'captivity',id:'C1'},count:3},
      {eventId:'k',tick:3,kind:'death',fromReservationId:'r2',count:5},
      {eventId:'r',tick:3,kind:'release',fromReservationId:'r2',status:'reserve',count:4},
    ];
    const input=structuredClone(d);
    const next=applyPersonnelBatch(d.cohorts,d.reservations,events,3);
    expect(next).toMatchObject({populationBefore:100,populationAfter:95,deaths:5,transferred:11,released:4});
    expect(next.reservations.map(r=>[r.id,r.count])).toEqual([['r2',20],['r3',8],['r4',3]]);
    expect(next.cohorts.find(x=>x.status==='reserve')?.count).toBe(4);
    expect(d).toEqual(input);
    expect(applyPersonnelBatch([...d.cohorts].reverse(),[...d.reservations].reverse(),[...events].reverse(),3)).toEqual(next);
  });
  it('returns cancelled training to civilians exactly once',()=>{
    const t=train(),op:PersonnelOperation={eventId:'c',tick:2,kind:'release',fromReservationId:'r1',status:'civilian',count:40};
    const result=applyPersonnelBatch(t.cohorts,t.reservations,[op],2);
    expect(result.cohorts).toEqual(rows);expect(result.reservations).toEqual([]);
    expect(()=>applyPersonnelBatch(result.cohorts,result.reservations,[{...op,tick:3}],3)).toThrow('unknown reservation');
  });
  it('rejects overspending and reuse of same-batch arrivals and IDs',()=>{
    expect(()=>applyPersonnelBatch(rows,[],[reserve('a','r1',60),reserve('b','r2',41)],1)).toThrow('overdraw');
    expect(()=>applyPersonnelBatch(rows,[],[reserve('a','r1',30),reserve('b','r1',30)],1)).toThrow('reservation ID');
    expect(()=>applyPersonnelBatch(rows,[],[reserve('a','r1',30),reserve('a','r2',30)],1)).toThrow('duplicate personnel event');
    const t=train();
    const release:PersonnelOperation={eventId:'c',tick:2,kind:'release',fromReservationId:'r1',status:'civilian',count:40};
    expect(()=>applyPersonnelBatch(t.cohorts,t.reservations,[release,{...reserve('b','r2',61),tick:2}],2)).toThrow('overdraw');
    expect(()=>applyPersonnelBatch(rows,[],[reserve('a','r1',30),{eventId:'d',tick:1,kind:'transfer',fromReservationId:'r1',reservationId:'r2',assignment:{kind:'unit',id:'U'},count:30}],1)).toThrow('unknown reservation');
    expect(()=>applyPersonnelBatch(t.cohorts,t.reservations,[release,{eventId:'k',tick:2,kind:'death',fromReservationId:'r1',count:1}],2)).toThrow('overdraw');
  });
  it('does not let one unit consume another unit\'s slice sharing the same cohort',()=>{
    const t=train();
    const d=applyPersonnelBatch(t.cohorts,t.reservations,[
      {eventId:'a',tick:2,kind:'transfer',fromReservationId:'r1',reservationId:'r2',assignment:{kind:'unit',id:'U1'},count:15},
      {eventId:'b',tick:2,kind:'transfer',fromReservationId:'r1',reservationId:'r3',assignment:{kind:'unit',id:'U2'},count:25},
    ],2);
    expect(d.cohorts.find(x=>x.status==='deployed')?.count).toBe(40);
    expect(()=>applyPersonnelBatch(d.cohorts,d.reservations,[{eventId:'k',tick:3,kind:'death',fromReservationId:'r2',count:16}],3)).toThrow('reservation overdraw');
    expect(()=>applyPersonnelBatch(d.cohorts,d.reservations,[{eventId:'x',tick:3,kind:'transfer',fromReservationId:'r2',reservationId:'r2',assignment:{kind:'recovery',id:'H'},count:15}],3)).toThrow('reservation ID');
    const result=applyPersonnelBatch(d.cohorts,d.reservations,[{eventId:'k',tick:3,kind:'death',fromReservationId:'r2',count:15}],3);
    expect(result.reservations.map(r=>[r.id,r.count])).toEqual([['r3',25]]);
    expect(result.populationAfter).toBe(85);
  });
  it('rejects orphaned, undercounted or duplicated military reservations',()=>{
    const t=train(),r=t.reservations[0];
    for(const ledger of [[],[{...r,count:39}],[r,r],[{...r,assignment:{kind:'unit' as const,id:'U'}}]]){
      expect(()=>assertPersonnelReservations(t.cohorts,ledger)).toThrow();
    }
    expect(()=>assertPersonnelReservations(rows,[r])).toThrow();
    const split:PersonnelReservation[]=[{...r,id:'a',count:15},{...r,id:'b',count:25}];
    expect(()=>assertPersonnelReservations(t.cohorts,split)).not.toThrow();
  });
  it('rejects invalid age, fractions and illegal transfers',()=>{
    expect(()=>applyPersonnelBatch([{...adult,ageBand:'0-14',count:100}],[],[{...reserve('a','r1',1),from:{...adult,ageBand:'0-14'}} as PersonnelOperation],1)).toThrow('ineligible');
    expect(()=>applyPersonnelBatch(rows,[],[reserve('a','r1',1.5)],1)).toThrow('invalid personnel count');
    const t=train();
    expect(()=>applyPersonnelBatch(t.cohorts,t.reservations,[{eventId:'x',tick:2,kind:'transfer',fromReservationId:'r1',reservationId:'r2',assignment:{kind:'captivity',id:'C'},count:1}],2)).toThrow('invalid personnel transfer');
  });
});
