// Candidate integrated POP generation, not yet the live WorldState authority.
import {AGE_BANDS,OCCUPATIONS,keyOf,copyKey,projectCohorts,applyDemographicBatch,
  type AgeBand,type Occupation,type CohortKey,type PopCohort,type PopulationEvent,type ProvincePopulationAuthority} from './popCohorts';
import {assertPersonnelReservations,applyPersonnelBatch,type PersonnelReservation,type PersonnelOperation} from './popPersonnel';
import {planPopulationFlows,POP_RATE_SCALE,type PopulationFlowCarry} from './popFlowCarry';

export interface PopSettlementState {
  version:1; lastTick:number; lastMonth:number;
  cohorts:PopCohort[]; reservations:PersonnelReservation[]; carries:PopulationFlowCarry[];
}
export interface PopContext { authorities:readonly ProvincePopulationAuthority[]; countryIds:readonly string[] }
export interface MonthlyRates { birthPpm:number; deathPpm:Record<AgeBand,number>; agePpm:Record<AgeBand,number> }
export interface SettlementInput {
  tick:number; monthly?:{month:number;rates:MonthlyRates};
  personnel:readonly PersonnelOperation[];
}
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const civil=(k:CohortKey)=>k.status==='civilian'||k.status==='reserve';
const integer=(n:number,min=0)=>Number.isSafeInteger(n)&&n>=min;
const flowId=(reason:string,key:CohortKey)=>JSON.stringify([reason,keyOf(key)]);
function validate(s:PopSettlementState,ctx:PopContext){
  if(s.version!==1||!integer(s.lastTick,-1)||!integer(s.lastMonth,-1))throw new RangeError('invalid POP checkpoint');
  if(!Array.isArray(s.cohorts)||!Array.isArray(s.reservations)||!Array.isArray(s.carries))throw new RangeError('invalid POP checkpoint rows');
  assertPersonnelReservations(s.cohorts,s.reservations);
  projectCohorts(s.cohorts,ctx.authorities,ctx.countryIds);
  planPopulationFlows(s.carries,[]);
}
export function createPopSettlement(cohorts:readonly PopCohort[],reservations:readonly PersonnelReservation[],ctx:PopContext,
  lastTick=-1,lastMonth=-1):PopSettlementState{
  const s:PopSettlementState={version:1,lastTick,lastMonth,cohorts:cohorts.map(c=>({...copyKey(c),count:c.count})),
    reservations:reservations.map(r=>({id:r.id,cohort:copyKey(r.cohort),assignment:{kind:r.assignment.kind,id:r.assignment.id},count:r.count})),carries:[]};
  validate(s,ctx);return canonical(s);
}
function canonical(s:PopSettlementState):PopSettlementState{
  return {version:1,lastTick:s.lastTick,lastMonth:s.lastMonth,
    cohorts:s.cohorts.map(c=>({...copyKey(c),count:c.count})).sort((a,b)=>cmp(keyOf(a),keyOf(b))),
    reservations:s.reservations.map(r=>({id:r.id,cohort:copyKey(r.cohort),assignment:{kind:r.assignment.kind,id:r.assignment.id},count:r.count})).sort((a,b)=>cmp(a.id,b.id)),
    carries:s.carries.map(c=>({streamId:c.streamId,remainder:c.remainder})).sort((a,b)=>cmp(a.streamId,b.streamId))};
}
export function encodePopSettlement(s:PopSettlementState,ctx:PopContext):string{
  validate(s,ctx);return JSON.stringify(canonical(s));
}
export function decodePopSettlement(encoded:string,ctx:PopContext):PopSettlementState{
  const s=JSON.parse(encoded) as PopSettlementState;
  if(!s||typeof s!=='object')throw new RangeError('invalid POP checkpoint');
  validate(s,ctx);return canonical(s);
}

/** One monotonic tick. Civilian natural deaths/aging and military reservations
 * compete for opening stock; no arrival or released personnel can be reused.
 * Military deaths/recovery/releases use explicit reservation operations.
 * Caller authorizes law, ownership, and events before invoking this candidate.
 */
export function settlePop(s:PopSettlementState,input:SettlementInput,ctx:PopContext){
  validate(s,ctx);
  if(!integer(input.tick)||input.tick<=s.lastTick)throw new RangeError('replayed or nonmonotonic POP tick');
  const events:PopulationEvent[]=[],eventIds=new Set<string>();
  let carries=s.carries,lastMonth=s.lastMonth;
  if(input.monthly){
    const {month,rates}=input.monthly;
    if(!integer(month)||month!==lastMonth+1)throw new RangeError('nonconsecutive POP month');
    const ratesAll=[rates.birthPpm,...AGE_BANDS.flatMap(a=>[rates.deathPpm[a],rates.agePpm[a]])];
    if(ratesAll.some(n=>!integer(n)||n>POP_RATE_SCALE)||rates.agePpm['65+']!==0)throw new RangeError('invalid monthly population rates');
    for(const a of AGE_BANDS)if(rates.deathPpm[a]+rates.agePpm[a]>POP_RATE_SCALE)throw new RangeError('monthly withdrawal rates exceed stock');
    const plans:{streamId:string;openingCount:number;ratePpm:number;reason:PopulationEvent['reason'];from:CohortKey|null;to:CohortKey|null}[]=[];
    for(const c of s.cohorts)if(civil(c)){
      const add=(reason:PopulationEvent['reason'],ratePpm:number,from:CohortKey|null,to:CohortKey|null)=>{
        plans.push({streamId:flowId(reason,c),openingCount:c.count,ratePpm,reason,from,to});
      };
      if(c.ageBand==='15-64')add('birth',rates.birthPpm,null,{...copyKey(c),ageBand:'0-14',occupation:'unemployed',status:'civilian'});
      add('naturalDeath',rates.deathPpm[c.ageBand],copyKey(c),null);
      const idx=AGE_BANDS.indexOf(c.ageBand);
      if(idx<2)add('age',rates.agePpm[c.ageBand],copyKey(c),{...copyKey(c),ageBand:AGE_BANDS[idx+1]});
    }
    const q=planPopulationFlows(s.carries,plans);
    carries=q.carries;lastMonth=month;
    const byId=new Map(plans.map(p=>[p.streamId,p]));
    for(const flow of q.flows)if(flow.count>0){
      const p=byId.get(flow.streamId)!;
      const id=JSON.stringify(['monthly',month,flow.streamId]);
      eventIds.add(id);events.push({id,tick:input.tick,reason:p.reason,fromKey:p.from,toKey:p.to,count:flow.count});
    }
  }
  const opening=new Map(s.cohorts.map(c=>[keyOf(c),BigInt(c.count)])),spent=new Map<string,bigint>();
  const debit=(k:CohortKey,n:number)=>{
    if(!integer(n,1))throw new RangeError('invalid POP withdrawal');
    const id=keyOf(k),next=(spent.get(id)??0n)+BigInt(n);
    if(next>(opening.get(id)??0n))throw new RangeError('combined POP opening stock overdraw');
    spent.set(id,next);
  };
  for(const e of events)if(e.fromKey)debit(e.fromKey,e.count);
  for(const op of input.personnel){
    if(eventIds.has(op.eventId))throw new RangeError('duplicate POP event ID');
    eventIds.add(op.eventId);
    if(op.kind==='reserve')debit(op.from,op.count);
  }
  const dem=applyDemographicBatch(s.cohorts,events,input.tick);
  // Demographic operations touch civilian/reserve only. The explicit combined
  // opening-stock debit above excludes reuse of demographic arrivals.
  const mil=applyPersonnelBatch(dem.cohorts,s.reservations,input.personnel,input.tick);
  const next=canonical({version:1,lastTick:input.tick,lastMonth,cohorts:mil.cohorts,reservations:mil.reservations,carries});
  validate(next,ctx);
  if(BigInt(mil.populationAfter)!==BigInt(dem.populationBefore)+BigInt(dem.births)-BigInt(dem.naturalDeaths)-BigInt(mil.deaths))
    throw new Error('integrated POP conservation violation');
  return {state:next,events,births:dem.births,naturalDeaths:dem.naturalDeaths,aged:dem.aged,
    militaryDeaths:mil.deaths,released:mil.released,transferred:mil.transferred,projection:projectCohorts(next.cohorts,ctx.authorities,ctx.countryIds)};
}

export type JobDemand={countryId:string;occupation:Exclude<Occupation,'unemployed'>;count:number;priority:number};
/** Explicit whole-person job allocation after settlement. Opening eligible adults
 * only, own citizenship and control; military/children/elderly not allocated.
 * No factory, fiscal or political mutation. */
export function allocatePopJobs(s:PopSettlementState,ctx:PopContext,demands:readonly JobDemand[]){
  validate(s,ctx);
  const rights=new Map(ctx.authorities.map(p=>[p.provinceId,p.controllerId]));
  const seen=new Set<string>();
  for(const d of demands){
    const id=JSON.stringify([d.countryId,d.occupation]);
    if(!ctx.countryIds.includes(d.countryId)||!OCCUPATIONS.includes(d.occupation)||String(d.occupation)==='unemployed'||
      !integer(d.count)||!integer(d.priority)||seen.has(id))throw new RangeError('invalid POP job demand');
    seen.add(id);
  }
  const output=new Map<string,PopCohort>(),eligible=new Map<string,{key:CohortKey;left:number}[]>();
  const put=(key:CohortKey,count:number)=>{
    if(count===0)return;
    const id=keyOf(key),n=(output.get(id)?.count??0)+count;
    if(!integer(n))throw new RangeError('POP job overflow');
    output.set(id,{...copyKey(key),count:n});
  };
  for(const c of canonical(s).cohorts){
    if(civil(c)&&c.ageBand==='15-64'&&rights.get(c.provinceId)===c.citizenshipId){
      const rows=eligible.get(c.citizenshipId)??[];
      rows.push({key:copyKey(c),left:c.count});eligible.set(c.citizenshipId,rows);
    }else put(c,c.count);
  }
  const cursors=new Map<string,number>();
  const allocations=[...demands].sort((a,b)=>cmp(a.countryId,b.countryId)||a.priority-b.priority||cmp(a.occupation,b.occupation)).map(d=>{
    let left=d.count,i=cursors.get(d.countryId)??0;
    const rows=eligible.get(d.countryId)??[];
    while(left>0&&i<rows.length){
      const row=rows[i],n=Math.min(left,row.left);
      put({...row.key,occupation:d.occupation},n);row.left-=n;left-=n;
      if(row.left===0)i++;
    }
    cursors.set(d.countryId,i);
    return {...d,allocated:d.count-left};
  });
  for(const rows of eligible.values())for(const row of rows)put({...row.key,occupation:'unemployed'},row.left);
  const state=canonical({...s,cohorts:[...output.values()]});
  validate(state,ctx);
  return {state,allocations};
}
export function summarizePop(s:PopSettlementState,ctx:PopContext,countryId:string){
  validate(s,ctx);
  if(!ctx.countryIds.includes(countryId))throw new RangeError('unknown POP country');
  const rights=new Map(ctx.authorities.map(p=>[p.provinceId,p.controllerId]));
  const ages:Record<AgeBand,number>={'0-14':0,'15-64':0,'65+':0};
  const occupations=Object.fromEntries(OCCUPATIONS.map(o=>[o,0])) as Record<Occupation,number>;
  let eligible=0,unemployed=0,mobilized=0;
  for(const c of s.cohorts)if(c.citizenshipId===countryId){
    ages[c.ageBand]+=c.count;
    if(!civil(c))mobilized+=c.count;
    else if(c.ageBand==='15-64'&&rights.get(c.provinceId)===countryId){
      eligible+=c.count;occupations[c.occupation]+=c.count;
      if(c.occupation==='unemployed')unemployed+=c.count;
    }
  }
  return {ages,occupations,eligible,unemployed,mobilized,unemployment:eligible===0?null:unemployed/eligible};
}
