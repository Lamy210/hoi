// Real current pack, smoke measurement only. No wall-clock correctness gates.
import {performance} from 'node:perf_hooks';
import {createEngine} from '../src/engine/engine';
import {hashWorld} from '../src/engine/core/hash';
import {loadTestPack} from '../tests/helpers';

async function main(){
  const pack=await loadTestPack();
  const opts={seed:20261130,playerCountryId:'JPN',difficulty:1 as const};
  const legacy=createEngine(pack,opts),atomic=createEngine(pack,{...opts,atomicTicks:true});
  const times:{legacy:number[],atomic:number[]}={legacy:[],atomic:[]};
  for(let day=0;day<65;day++){
    for(const [key,engine] of [['legacy',legacy],['atomic',atomic]] as const){
      const start=performance.now();
      engine.stepTick();
      const duration=performance.now()-start;
      if(day>=5)times[key].push(duration);
    }
    if(hashWorld(legacy.world)!==hashWorld(atomic.world))throw new Error('tick hash mismatch: '+day);
  }
  const stats=(samples:number[])=>{
    const sorted=[...samples].sort((a,b)=>a-b);
    return {samples:sorted.length,p50Ms:sorted[Math.floor((sorted.length-1)*0.5)],
      p95Ms:sorted[Math.ceil(sorted.length*0.95)-1],totalMs:sorted.reduce((a,b)=>a+b,0)};
  };
  console.log(JSON.stringify({kind:'atomic-tick-smoke-v1',provinces:pack.provinces.length,
    divisions:legacy.world.units.length,legacy:stats(times.legacy),atomic:stats(times.atomic),
    hashesMatch:true},null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
