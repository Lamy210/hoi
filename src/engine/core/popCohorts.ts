// Pure next-generation POP transition contract. Not a second live population store.
export const AGE_BANDS=['0-14','15-64','65+'] as const;
export const OCCUPATIONS=['agriculture','mining','industry','construction','services','research','administration','other','unemployed'] as const;
export const PERSONNEL_STATES=['civilian','available','training','deployed','garrison','recovering','captive','reserve'] as const;
export type AgeBand=typeof AGE_BANDS[number];
export type Occupation=typeof OCCUPATIONS[number];
export type PersonnelStatus=typeof PERSONNEL_STATES[number];
export interface CohortKey {
  provinceId:string; citizenshipId:string; ageBand:AgeBand;
  occupation:Occupation; status:PersonnelStatus; residenceStatus:'resident'|'displaced';
  literacyBand:string;
}
export interface PopCohort extends CohortKey {count:number}
export type DemographicReason='birth'|'naturalDeath'|'warDeath'|'age'|'migration';
export interface PopulationEvent {
  id:string; tick:number; reason:DemographicReason;
  fromKey:CohortKey|null; toKey:CohortKey|null; count:number;
}
const MAX=BigInt(Number.MAX_SAFE_INTEGER);
function checked(n:number):bigint{
  if(!Number.isSafeInteger(n)||n<0)throw new RangeError('invalid population count');
  return BigInt(n);
}
function numberOf(n:bigint):number{
  if(n<0n||n>MAX)throw new RangeError('population count overflow');
  return Number(n);
}
function validId(s:unknown):s is string{return typeof s==='string'&&s.length>0;}
export function keyOf(k:CohortKey):string{
  if(!k||!validId(k.provinceId)||!validId(k.citizenshipId)||!validId(k.literacyBand)||
    !AGE_BANDS.includes(k.ageBand)||!OCCUPATIONS.includes(k.occupation)||!PERSONNEL_STATES.includes(k.status)||
    !['resident','displaced'].includes(k.residenceStatus))throw new RangeError('invalid cohort key');
  return JSON.stringify([k.provinceId,k.citizenshipId,k.ageBand,k.occupation,k.status,k.residenceStatus,k.literacyBand]);
}
export function copyKey(k:CohortKey):CohortKey{
  return {provinceId:k.provinceId,citizenshipId:k.citizenshipId,ageBand:k.ageBand,
    occupation:k.occupation,status:k.status,residenceStatus:k.residenceStatus,literacyBand:k.literacyBand};
}
function sameExcept(a:CohortKey,b:CohortKey,except:readonly (keyof CohortKey)[]):boolean{
  return (Object.keys(copyKey(a)) as (keyof CohortKey)[]).every(k=>except.includes(k)||a[k]===b[k]);
}
function compare(a:string,b:string):number{return a<b?-1:a>b?1:0;}

/** Exact largest remainder initial age allocation; weights in basis points.
 * Caller supplies calibrated weights, no implicit demographic assumptions.
 */
export function splitAgeCounts(total:number,weights:readonly [number,number,number]):Record<AgeBand,number>{
  const n=checked(total);
  if(weights.length!==3||weights.some(w=>!Number.isSafeInteger(w)||w<0||w>10000)||
    weights.reduce((a,b)=>a+b,0)!==10000)throw new RangeError('invalid age weights');
  const raw=weights.map(w=>n*BigInt(w));
  const counts=raw.map(x=>x/10000n);
  const order=[0,1,2].sort((a,b)=>Number(raw[b]%10000n-raw[a]%10000n)||a-b);
  const left=Number(n-counts.reduce((a,b)=>a+b,0n));
  for(let i=0;i<left;i++)counts[order[i]]++;
  return {'0-14':numberOf(counts[0]),'15-64':numberOf(counts[1]),'65+':numberOf(counts[2])};
}

function validateEvent(e:PopulationEvent):void{
  if(!validId(e.id)||!Number.isSafeInteger(e.tick)||e.tick<0||checked(e.count)===0n)
    throw new RangeError('invalid population event');
  const a=e.fromKey,b=e.toKey;
  if(a)keyOf(a);if(b)keyOf(b);
  switch(e.reason){
    case 'birth':
      if(a!==null||!b||b.ageBand!=='0-14'||b.status!=='civilian'||b.occupation!=='unemployed')
        throw new RangeError('invalid birth');
      break;
    case 'naturalDeath':case 'warDeath':
      if(!a||b!==null)throw new RangeError('invalid death');
      break;
    case 'age':
      if(!a||!b||AGE_BANDS.indexOf(b.ageBand)!==AGE_BANDS.indexOf(a.ageBand)+1||
        !sameExcept(a,b,['ageBand']))throw new RangeError('invalid aging');
      break;
    case 'migration':
      if(!a||!b||a.provinceId===b.provinceId||!['civilian','reserve'].includes(a.status)||
        !sameExcept(a,b,['provinceId','residenceStatus']))throw new RangeError('invalid migration');
      break;
    default:throw new RangeError('unknown population event');
  }
}

export interface DemographicBatchResult{
  cohorts:PopCohort[];
  births:number; naturalDeaths:number; warDeaths:number; aged:number; migrated:number;
  populationBefore:number; populationAfter:number;
}

/** Apply one tick of already authorized demographic flows against opening stock.
 * Every withdrawal competes against the same original cohort. Arrivals cannot
 * be withdrawn again in this batch. No mutations or implicit clipping.
 * Caller must validate scenario IDs, path/policy, military reservations and
 * durable event deduplication before committing this pure result to WorldState.
 */
export function applyDemographicBatch(rows:readonly PopCohort[],events:readonly PopulationEvent[],tick:number):DemographicBatchResult{
  if(!Number.isSafeInteger(tick)||tick<0)throw new RangeError('invalid demographic tick');
  const opening=new Map<string,bigint>(),keys=new Map<string,CohortKey>(),withdraw=new Map<string,bigint>(),credit=new Map<string,bigint>();
  let before=0n,births=0n,naturalDeaths=0n,warDeaths=0n,aged=0n,migrated=0n;
  for(const row of rows){
    const k=keyOf(row),n=checked(row.count);
    if(opening.has(k)||n===0n)throw new RangeError('duplicate or empty cohort');
    opening.set(k,n);keys.set(k,copyKey(row));before+=n;
  }
  numberOf(before);
  const seen=new Set<string>();
  for(const e of events){
    validateEvent(e);
    if(e.tick!==tick||seen.has(e.id))throw new RangeError('wrong tick or duplicate population event');
    seen.add(e.id);
    const n=checked(e.count);
    if(e.fromKey){
      const k=keyOf(e.fromKey),used=(withdraw.get(k)??0n)+n;
      if(used>(opening.get(k)??0n))throw new RangeError('cohort overdraw');
      withdraw.set(k,used);
    }
    if(e.toKey){
      const k=keyOf(e.toKey);
      keys.set(k,copyKey(e.toKey));credit.set(k,(credit.get(k)??0n)+n);
    }
    switch(e.reason){
      case 'birth':births+=n;break;
      case 'naturalDeath':naturalDeaths+=n;break;
      case 'warDeath':warDeaths+=n;break;
      case 'age':aged+=n;break;
      case 'migration':migrated+=n;break;
    }
  }
  const cohorts:PopCohort[]=[];
  let after=0n;
  for(const k of [...keys.keys()].sort(compare)){
    const n=(opening.get(k)??0n)-(withdraw.get(k)??0n)+(credit.get(k)??0n);
    if(n>0n)cohorts.push({...keys.get(k)!,count:numberOf(n)});
    after+=n;
  }
  if(after!==before+births-naturalDeaths-warDeaths)throw new Error('population conservation violation');
  return {cohorts,births:numberOf(births),naturalDeaths:numberOf(naturalDeaths),warDeaths:numberOf(warDeaths),
    aged:numberOf(aged),migrated:numberOf(migrated),populationBefore:numberOf(before),populationAfter:numberOf(after)};
}

export interface ProvinceDemographicSeed {
  provinceId:string; citizenshipId:string; population:number;
  ageWeights:readonly [number,number,number]; literacyBand:string;
}
/** Initial civilian-only cohorts. Existing military reservations must be
 * explicitly allocated in the cutover before this can replace live state. */
export function initializeCivilianCohorts(seeds:readonly ProvinceDemographicSeed[]):PopCohort[]{
  const ids=new Set<string>(),rows:PopCohort[]=[];
  let total=0n;
  for(const seed of seeds){
    if(!validId(seed.provinceId)||!validId(seed.citizenshipId)||!validId(seed.literacyBand)||ids.has(seed.provinceId))
      throw new RangeError('invalid or duplicate province seed');
    ids.add(seed.provinceId);
    total+=checked(seed.population);numberOf(total);
    const ages=splitAgeCounts(seed.population,seed.ageWeights);
    for(const ageBand of AGE_BANDS)if(ages[ageBand]>0)rows.push({
      provinceId:seed.provinceId,citizenshipId:seed.citizenshipId,ageBand,
      occupation:'unemployed',status:'civilian',residenceStatus:'resident',
      literacyBand:seed.literacyBand,count:ages[ageBand],
    });
  }
  return rows.sort((a,b)=>compare(keyOf(a),keyOf(b)));
}
export interface ProvincePopulationAuthority {
  provinceId:string; ownerId:string; controllerId:string;
}
export interface CountryPopulationProjection {
  countryId:string; citizens:number; ownedResidents:number; controlledResidents:number;
  controlledCitizenAdults:number; eligibleCivilianAdults:number; mobilizedCitizens:number;
}
export interface ProvincePopulationProjection {
  provinceId:string; residents:number; ages:Record<AgeBand,number>;
}
export interface PopulationProjection {
  total:number; provinces:ProvincePopulationProjection[]; countries:CountryPopulationProjection[];
}

/** All views from one set of cohorts. Ownership, control and citizenship are
 * independent. Eligible adults are citizens under their own country's control,
 * civilian or reserve; displacement does not by itself confer or remove rights.
 * Policy, alive state, protected labor and exact reservations are caller gates. */
export function projectCohorts(rows:readonly PopCohort[],authorities:readonly ProvincePopulationAuthority[],countryIds:readonly string[]):PopulationProjection{
  const countries=new Map<string,CountryPopulationProjection>();
  for(const countryId of countryIds){
    if(!validId(countryId)||countries.has(countryId))throw new RangeError('invalid or duplicate country');
    countries.set(countryId,{countryId,citizens:0,ownedResidents:0,controlledResidents:0,controlledCitizenAdults:0,eligibleCivilianAdults:0,mobilizedCitizens:0});
  }
  const provinces=new Map<string,ProvincePopulationProjection>(),rights=new Map<string,ProvincePopulationAuthority>();
  for(const p of authorities){
    if(!validId(p.provinceId)||rights.has(p.provinceId)||!countries.has(p.ownerId)||!countries.has(p.controllerId))
      throw new RangeError('invalid province authority');
    rights.set(p.provinceId,p);
    provinces.set(p.provinceId,{provinceId:p.provinceId,residents:0,ages:{'0-14':0,'15-64':0,'65+':0}});
  }
  const seen=new Set<string>();
  let total=0n;
  for(const row of rows){
    const key=keyOf(row),count=checked(row.count);
    if(seen.has(key)||count===0n)throw new RangeError('duplicate or empty cohort');
    seen.add(key);
    const p=provinces.get(row.provinceId),right=rights.get(row.provinceId),citizen=countries.get(row.citizenshipId);
    if(!p||!right||!citizen)throw new RangeError('unknown cohort reference');
    total+=count;numberOf(total);
    // Each field is a subset of the validated world total and remains safe.
    p.residents+=row.count;p.ages[row.ageBand]+=row.count;
    citizen.citizens+=row.count;
    countries.get(right.ownerId)!.ownedResidents+=row.count;
    countries.get(right.controllerId)!.controlledResidents+=row.count;
    const civilian=row.status==='civilian'||row.status==='reserve';
    if(!civilian)citizen.mobilizedCitizens+=row.count;
    if(row.ageBand==='15-64'&&right.controllerId===row.citizenshipId){
      citizen.controlledCitizenAdults+=row.count;
      if(civilian)citizen.eligibleCivilianAdults+=row.count;
    }
  }
  return {total:numberOf(total),provinces:[...provinces.values()].sort((a,b)=>compare(a.provinceId,b.provinceId)),
    countries:[...countries.values()].sort((a,b)=>compare(a.countryId,b.countryId))};
}

/** Old whole-population mobilization rate (basis points) calibrated once against
 * the fixed 60% reference adult share. The denominator is the current eligible
 * adult stock INCLUDING already mobilized adults in that territory, not just
 * free civilians. Existing mobilized citizens are deducted separately. */
export function adultMobilizationCap(eligibleAdultStock:number,oldPopulationRateBps:number):number{
  const n=checked(eligibleAdultStock);
  if(!Number.isSafeInteger(oldPopulationRateBps)||oldPopulationRateBps<0||oldPopulationRateBps>6000)
    throw new RangeError('invalid mobilization rate');
  return numberOf(n*BigInt(oldPopulationRateBps)/6000n);
}
