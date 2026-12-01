// Pure fixed-point quantization for the future monthly POP event planner.
// No WorldState mutation, event authorization or durable replay protection.
export const POP_RATE_SCALE=1_000_000;
export interface PopulationFlowCarry { streamId:string; remainder:number }
export interface PopulationFlowInput {
  // Stable, reason-specific stream identity supplied by the event planner.
  streamId:string; openingCount:number; ratePpm:number;
}
export interface QuantizedPopulationFlow {streamId:string; count:number; remainder:number}
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const validId=(id:unknown):id is string=>typeof id==='string'&&id.length>0;
const inRange=(n:number,max:number)=>Number.isSafeInteger(n)&&n>=0&&n<=max;

/** Quantize independent nonnegative expectations using exact integer arithmetic.
 * Rate is per settlement period, not an annual rate. Unscheduled streams retain
 * their carry; an explicit retirement/migration policy belongs to the caller.
 * Caller must check combined withdrawals against opening stock and commit
 * residuals together with authorized events, never after a rejected batch.
 */
export function planPopulationFlows(previous:readonly PopulationFlowCarry[],
  inputs:readonly PopulationFlowInput[]){
  const carries=new Map<string,number>();
  for(const row of previous){
    if(!validId(row.streamId)||!inRange(row.remainder,POP_RATE_SCALE-1)||carries.has(row.streamId))
      throw new RangeError('invalid or duplicate population flow carry');
    carries.set(row.streamId,row.remainder);
  }
  const seen=new Set<string>(),flows:QuantizedPopulationFlow[]=[];
  const scale=BigInt(POP_RATE_SCALE);
  for(const input of inputs){
    const {streamId,openingCount,ratePpm}=input;
    if(!validId(streamId)||seen.has(streamId)||!inRange(openingCount,Number.MAX_SAFE_INTEGER)||
      !inRange(ratePpm,POP_RATE_SCALE))throw new RangeError('invalid or duplicate population flow input');
    seen.add(streamId);
    const numerator=BigInt(openingCount)*BigInt(ratePpm)+BigInt(carries.get(streamId)??0);
    const count=Number(numerator/scale),remainder=Number(numerator%scale);
    // For rates <= 1 and carry < scale this is guaranteed by construction.
    if(count>openingCount||!Number.isSafeInteger(count))throw new RangeError('population flow overflow');
    carries.set(streamId,remainder);
    flows.push({streamId,count,remainder});
  }
  return {flows:flows.sort((a,b)=>cmp(a.streamId,b.streamId)),
    carries:[...carries].sort(([a],[b])=>cmp(a,b)).map(([streamId,remainder])=>({streamId,remainder}))};
}
