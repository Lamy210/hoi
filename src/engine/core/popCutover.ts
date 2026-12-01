// Read-only cutover planner. Does not install a second live population store.
import {initializeCivilianCohorts,projectCohorts,keyOf,copyKey,type ProvinceDemographicSeed,type ProvincePopulationAuthority} from './popCohorts';
import {applyPersonnelBatch,type PersonnelAssignment,type PersonnelOperation} from './popPersonnel';

export interface LegacyPersonnel {
  countryId:string; assignment:PersonnelAssignment; amount:number;
}
export interface RoundedPersonnel extends LegacyPersonnel {
  count:number;
  adjustment:number; // integer allocation minus original continuous quantity, not a casualty
}
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const idOf=(r:LegacyPersonnel)=>JSON.stringify([r.countryId,r.assignment.kind,r.assignment.id]);
const validId=(s:unknown):s is string=>typeof s==='string'&&s.length>0;
const MAX=BigInt(Number.MAX_SAFE_INTEGER);

// Exact binary64 fractional remainder in units of 2^-1074. This avoids
// summation-order differences and half-integer rounding drift.
const DEN=1n<<1074n;
function fractionalUnits(x:number):bigint{
  const fraction=x-Math.floor(x);
  const view=new DataView(new ArrayBuffer(8));
  view.setFloat64(0,fraction);
  const bits=view.getBigUint64(0),exponent=Number((bits>>52n)&2047n);
  const mantissa=bits&((1n<<52n)-1n);
  return exponent===0?mantissa:((1n<<52n)|mantissa)<<BigInt(exponent-1);
}
export function roundLegacyPersonnel(input:readonly LegacyPersonnel[]):RoundedPersonnel[]{
  const seen=new Set<string>(),groups=new Map<string,LegacyPersonnel[]>();
  for(const r of input){
    if(!validId(r.countryId)||!validId(r.assignment.id)||!['pool','training','unit'].includes(r.assignment.kind)||
      !Number.isFinite(r.amount)||r.amount<0||r.amount>Number.MAX_SAFE_INTEGER)
      throw new RangeError('invalid legacy personnel');
    const key=idOf(r);
    if(seen.has(key))throw new RangeError('duplicate legacy assignment');
    seen.add(key);
    if(!groups.has(r.countryId))groups.set(r.countryId,[]);
    groups.get(r.countryId)!.push(r);
  }
  const result:RoundedPersonnel[]=[];
  for(const rows of groups.values()){
    const parts=rows.map(r=>({r,count:Math.floor(r.amount),fraction:fractionalUnits(r.amount)}));
    const floors=parts.reduce((n,p)=>n+BigInt(p.count),0n);
    const extras=(parts.reduce((n,p)=>n+p.fraction,0n)+DEN/2n)/DEN;
    if(floors+extras>MAX)throw new RangeError('legacy personnel total overflow');
    parts.sort((a,b)=>a.fraction>b.fraction?-1:a.fraction<b.fraction?1:cmp(idOf(a.r),idOf(b.r)));
    for(let i=0;i<Number(extras);i++)parts[i].count++;
    for(const p of parts)result.push({countryId:p.r.countryId,assignment:{...p.r.assignment},amount:p.r.amount,
      count:p.count,adjustment:p.count-p.r.amount});
  }
  return result.sort((a,b)=>cmp(idOf(a),idOf(b)));
}

/** Preview with an explicit legacy-origin assumption: draw from citizen
 * adult cohorts in stable key order. Pool requires own-controlled territory;
 * existing training and units may originate in occupied or foreign territory.
 * Existing personnel are not new recruitment and are not cut by a legal cap.
 * Missing historical citizenship/origin data is not reconstructed as fact.
 */
export function planPopCutover(seeds:readonly ProvinceDemographicSeed[],
  authorities:readonly ProvincePopulationAuthority[],countryIds:readonly string[],
  legacy:readonly LegacyPersonnel[]){
  const initial=initializeCivilianCohorts(seeds);
  const projection=projectCohorts(initial,authorities,countryIds);
  const seedIds=new Set(seeds.map(s=>s.provinceId));
  if(authorities.some(p=>!seedIds.has(p.provinceId)))throw new RangeError('missing province demographic seed');
  const countries=new Set(countryIds),rights=new Map(authorities.map(p=>[p.provinceId,p]));
  // Empty provinces produce no cohort rows, so validate references on the
  // seeds themselves as well as on the projected nonempty cohorts.
  for(const seed of seeds){
    if(!rights.has(seed.provinceId))throw new RangeError('unknown seed province');
    if(!countries.has(seed.citizenshipId))throw new RangeError('unknown seed citizenship');
  }
  const rounded=roundLegacyPersonnel(legacy);
  if(rounded.some(r=>!countries.has(r.countryId)))throw new RangeError('unknown legacy personnel country');
  // Per-country cursors avoid rescanning exhausted origins for every division.
  // The controlled and all-origin lists share the same remaining stock objects.
  type Origin={key:ReturnType<typeof copyKey>;left:number};
  type Cursor={rows:Origin[];index:number};
  const all=new Map<string,Cursor>(),controlled=new Map<string,Cursor>();
  const append=(map:Map<string,Cursor>,id:string,row:Origin)=>{
    if(!map.has(id))map.set(id,{rows:[],index:0});
    map.get(id)!.rows.push(row);
  };
  for(const c of initial)if(c.ageBand==='15-64'){
    const row={key:copyKey(c),left:c.count};
    append(all,c.citizenshipId,row);
    if(rights.get(c.provinceId)!.controllerId===c.citizenshipId)append(controlled,c.citizenshipId,row);
  }
  const order=[...rounded].sort((a,b)=>Number(b.assignment.kind==='pool')-Number(a.assignment.kind==='pool')||cmp(idOf(a),idOf(b)));
  const operations:PersonnelOperation[]=[];
  for(const r of order){
    let left=r.count;
    const cursor=(r.assignment.kind==='pool'?controlled:all).get(r.countryId);
    while(left>0&&cursor&&cursor.index<cursor.rows.length){
      const row=cursor.rows[cursor.index];
      if(row.left===0){cursor.index++;continue;}
      const n=Math.min(row.left,left),id=JSON.stringify(['cutover',idOf(r),keyOf(row.key)]);
      operations.push({kind:'reserve',eventId:id,tick:0,count:n,from:row.key,reservationId:id,assignment:r.assignment});
      left-=n;row.left-=n;
    }
    if(left!==0)throw new RangeError('insufficient adult population for '+idOf(r));
  }
  const next=applyPersonnelBatch(initial,[],operations,0);
  const after=projectCohorts(next.cohorts,authorities,countryIds);
  if(after.total!==projection.total||after.provinces.some((p,i)=>p.residents!==projection.provinces[i].residents))
    throw new Error('cutover population conservation violation');
  // A zero-person active division cannot be silently deleted or activated
  // during cutover. Report it explicitly; this preview never changes units.
  const zeroUnitAssignments=rounded.filter(r=>r.assignment.kind==='unit'&&r.count===0)
    .map(r=>({countryId:r.countryId,unitId:r.assignment.id,legacyAmount:r.amount}));
  return {rounding:rounded,cohorts:next.cohorts,reservations:next.reservations,projection:after,zeroUnitAssignments};
}
