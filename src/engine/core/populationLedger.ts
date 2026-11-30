// Province totals are the demographic stock; country totals are derived.
// This is an integer aggregate, not yet a citizenship/age/occupation POP ledger.
import type {WorldState} from './state';
import {deriveStream} from './rng';

export function integerPopulation(value:number):number {
  if(!Number.isFinite(value)||value<0||value>Number.MAX_SAFE_INTEGER)
    throw new RangeError('invalid population');
  return Math.round(value);
}

export function ownedPopulationTotals(w:WorldState):number[]{
  if(w.prov.population.length!==w.prov.count||w.prov.owner.length!==w.prov.count)
    throw new RangeError('invalid population dimensions');
  const totals=Array<number>(w.countries.count).fill(0);
  for(let p=0;p<w.prov.count;p++){
    const n=w.prov.population[p],c=w.prov.owner[p];
    if(!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(c)||c<0||c>=totals.length)
      throw new RangeError('invalid province population or owner');
    totals[c]+=n;
    if(!Number.isSafeInteger(totals[c]))throw new RangeError('population total overflow');
  }
  return totals;
}

export function reconcileOwnedPopulation(w:WorldState):void{
  w.countries.population=ownedPopulationTotals(w);
}
export function assertPopulationIntegrity(w:WorldState):void{
  const totals=ownedPopulationTotals(w);
  if(w.countries.population.length!==totals.length||
    totals.some((n,c)=>w.countries.population[c]!==n))
    throw new RangeError('country population does not match owned provinces');
}

/** Signed net demographic change. Unbiased-in-expectation stochastic rounding
 * uses an independent province/day stream; no hidden residual or mutable RNG.
 * Net growth is not an estimate of separate births/deaths.
 */
export function netPopulationChange(n:number,rate:number,seed:number,tick:number,provinceId:string):number{
  if(!Number.isSafeInteger(n)||n<0||!Number.isFinite(rate)||rate< -1)
    throw new RangeError('invalid demographic flow');
  const expected=n*rate;
  if(!Number.isFinite(expected)||!Number.isSafeInteger(Math.floor(expected)))
    throw new RangeError('demographic flow overflow');
  const low=Math.floor(expected),fraction=expected-low;
  const delta=low+(fraction>0&&deriveStream(seed,'population-net-v1',JSON.stringify([tick,provinceId])).nextFloat()<fraction?1:0);
  if(!Number.isSafeInteger(n+delta)||n+delta<0)throw new RangeError('population overflow');
  return delta;
}
