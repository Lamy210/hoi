// Pure personnel reservation ledger. Not yet part of live WorldState.
import {keyOf,copyKey,type CohortKey,type PopCohort,type PersonnelStatus} from './popCohorts';

const ASSIGNMENT_STATUS={
  pool:'available',training:'training',unit:'deployed',garrison:'garrison',
  recovery:'recovering',captivity:'captive',
} as const;
export type AssignmentKind=keyof typeof ASSIGNMENT_STATUS;
export interface PersonnelAssignment {kind:AssignmentKind; id:string}
export interface PersonnelReservation {
  id:string; cohort:CohortKey; assignment:PersonnelAssignment; count:number;
}
interface OperationBase {eventId:string;tick:number;count:number}
export type PersonnelOperation=OperationBase & (
  {kind:'reserve';from:CohortKey;reservationId:string;assignment:PersonnelAssignment} |
  {kind:'transfer';fromReservationId:string;reservationId:string;assignment:PersonnelAssignment} |
  {kind:'release';fromReservationId:string;status:'civilian'|'reserve'} |
  {kind:'death';fromReservationId:string}
);
export interface PersonnelBatchResult {
  cohorts:PopCohort[]; reservations:PersonnelReservation[];
  reserved:number; transferred:number; released:number; deaths:number;
  populationBefore:number; populationAfter:number;
}
const MAX=BigInt(Number.MAX_SAFE_INTEGER);
const nonempty=(s:unknown):s is string=>typeof s==='string'&&s.length>0;
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
function positive(n:number):bigint{
  if(!Number.isSafeInteger(n)||n<=0)throw new RangeError('invalid personnel count');
  return BigInt(n);
}
function safe(n:bigint):number{
  if(n<0n||n>MAX)throw new RangeError('personnel count overflow');
  return Number(n);
}
function civilian(s:PersonnelStatus):boolean{return s==='civilian'||s==='reserve';}
function statusOf(a:PersonnelAssignment):PersonnelStatus{
  if(!a||!Object.prototype.hasOwnProperty.call(ASSIGNMENT_STATUS,a.kind)||!nonempty(a.id))
    throw new RangeError('invalid personnel assignment');
  return ASSIGNMENT_STATUS[a.kind];
}
function cloneAssignment(a:PersonnelAssignment):PersonnelAssignment{return {kind:a.kind,id:a.id};}
function cloneReservation(r:PersonnelReservation,count=r.count):PersonnelReservation{
  return {id:r.id,cohort:copyKey(r.cohort),assignment:cloneAssignment(r.assignment),count};
}
const TRANSFERS:Record<AssignmentKind,readonly AssignmentKind[]>={
  pool:['training','unit'],training:['pool','unit'],
  unit:['unit','garrison','recovery','captivity'],
  garrison:['unit','garrison','recovery','captivity'],
  recovery:['pool','unit','recovery'],captivity:['recovery','captivity'],
};

/** Every noncivilian cohort person belongs to exactly one reservation slice.
 * A slice can be split across operations, but never overdrawn. */
export function assertPersonnelReservations(rows:readonly PopCohort[],reservations:readonly PersonnelReservation[]):void{
  const stocks=new Map<string,bigint>(),held=new Map<string,bigint>(),ids=new Set<string>();
  let total=0n;
  for(const row of rows){
    const k=keyOf(row),n=positive(row.count);
    if(stocks.has(k))throw new RangeError('duplicate cohort');
    stocks.set(k,n);total+=n;
    if(!civilian(row.status))held.set(k,0n);
  }
  safe(total);
  for(const r of reservations){
    if(!nonempty(r.id)||ids.has(r.id)||statusOf(r.assignment)!==r.cohort.status)
      throw new RangeError('invalid or duplicate reservation');
    ids.add(r.id);
    const k=keyOf(r.cohort);
    if(!held.has(k))throw new RangeError('reservation has no military cohort');
    held.set(k,held.get(k)!+positive(r.count));
  }
  for(const [k,n] of held)if(stocks.get(k)!==n)throw new RangeError('reservation and cohort mismatch');
}

/** One authorized phase batch. Opening stock is the only spendable stock.
 * New IDs cannot reuse opening IDs even when an old slice is exhausted.
 * No operation changes citizenship, province, age or occupation.
 * Caller gates: law, authority, protected labor, unit/order ownership,
 * durable event replay watermark, and simultaneous demographic settlement.
 */
export function applyPersonnelBatch(
  rows:readonly PopCohort[],reservations:readonly PersonnelReservation[],
  operations:readonly PersonnelOperation[],tick:number,
):PersonnelBatchResult{
  if(!Number.isSafeInteger(tick)||tick<0)throw new RangeError('invalid personnel tick');
  assertPersonnelReservations(rows,reservations);
  const opening=new Map(rows.map(r=>[keyOf(r),BigInt(r.count)]));
  const keys=new Map(rows.map(r=>[keyOf(r),copyKey(r)]));
  const remaining=new Map(reservations.map(r=>[r.id,BigInt(r.count)]));
  const old=new Map(reservations.map(r=>[r.id,r]));
  const usedIds=new Set(old.keys()),events=new Set<string>();
  const withdrawals=new Map<string,bigint>(),credits=new Map<string,bigint>();
  const added:PersonnelReservation[]=[];
  let reserved=0n,transferred=0n,released=0n,deaths=0n;
  const take=(k:CohortKey,n:bigint)=>{
    const key=keyOf(k),used=(withdrawals.get(key)??0n)+n;
    if(used>(opening.get(key)??0n))throw new RangeError('personnel cohort overdraw');
    withdrawals.set(key,used);
  };
  const put=(k:CohortKey,n:bigint)=>{
    const key=keyOf(k);keys.set(key,copyKey(k));
    credits.set(key,(credits.get(key)??0n)+n);
  };
  const create=(id:string,cohort:CohortKey,assignment:PersonnelAssignment,n:bigint)=>{
    if(!nonempty(id)||usedIds.has(id))throw new RangeError('duplicate or invalid new reservation ID');
    usedIds.add(id);
    const next={...copyKey(cohort),status:statusOf(assignment)};
    put(next,n);added.push({id,cohort:next,assignment:cloneAssignment(assignment),count:safe(n)});
  };
  for(const op of operations){
    if(!nonempty(op.eventId)||events.has(op.eventId)||op.tick!==tick)
      throw new RangeError('wrong tick or duplicate personnel event');
    events.add(op.eventId);
    const n=positive(op.count);
    if(op.kind==='reserve'){
      if(!civilian(op.from.status)||op.from.ageBand!=='15-64'||!['pool','training','unit'].includes(op.assignment.kind))
        throw new RangeError('ineligible personnel reservation');
      take(op.from,n);create(op.reservationId,op.from,op.assignment,n);reserved+=n;
      continue;
    }
    if(op.kind!=='transfer'&&op.kind!=='release'&&op.kind!=='death')throw new RangeError('invalid personnel operation');
    const from=old.get(op.fromReservationId);
    if(!from||n>remaining.get(from.id)!)throw new RangeError('reservation overdraw or unknown reservation');
    remaining.set(from.id,remaining.get(from.id)!-n);
    take(from.cohort,n);
    if(op.kind==='transfer'){
      statusOf(op.assignment);
      if(!TRANSFERS[from.assignment.kind].includes(op.assignment.kind)||
        (from.assignment.kind===op.assignment.kind&&from.assignment.id===op.assignment.id))
        throw new RangeError('invalid personnel transfer');
      create(op.reservationId,from.cohort,op.assignment,n);transferred+=n;
    }else if(op.kind==='release'){
      if(!civilian(op.status))throw new RangeError('invalid release status');
      // Release from captivity is allowed only after the caller authorizes it.
      put({...copyKey(from.cohort),status:op.status},n);released+=n;
    }else deaths+=n;
  }
  const cohorts:PopCohort[]=[];
  let before=0n,after=0n;
  for(const key of [...keys.keys()].sort(compare)){
    const n=opening.get(key)??0n;
    before+=n;
    const next=n-(withdrawals.get(key)??0n)+(credits.get(key)??0n);
    after+=next;
    if(next>0n)cohorts.push({...keys.get(key)!,count:safe(next)});
  }
  const nextReservations=reservations.filter(r=>remaining.get(r.id)!>0n)
    .map(r=>cloneReservation(r,safe(remaining.get(r.id)!))).concat(added)
    .sort((a,b)=>compare(a.id,b.id));
  if(after!==before-deaths)throw new Error('personnel population conservation violation');
  assertPersonnelReservations(cohorts,nextReservations);
  return {cohorts,reservations:nextReservations,reserved:safe(reserved),transferred:safe(transferred),
    released:safe(released),deaths:safe(deaths),populationBefore:safe(before),populationAfter:safe(after)};
}
