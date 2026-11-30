// Real engine + synthetic 2000-province workload; no wall-clock correctness gates.
import {performance} from 'node:perf_hooks';
import {hashWorld} from '../src/engine/core/hash';
import {loadTestPack} from '../tests/helpers';
import {makeLargeWorldPack,createLargeWorldEngine,type LargeWorldMode} from './largeWorldFixture';

async function main(){
  const pack=makeLargeWorldPack(await loadTestPack());
  const results=[];
  for(const mode of ['peace','war'] as const satisfies readonly LargeWorldMode[]){
    const legacy=createLargeWorldEngine(pack,mode,false),atomic=createLargeWorldEngine(pack,mode,true);
    const times={legacy:[] as number[],atomic:[] as number[]};
    if(hashWorld(legacy.world)!==hashWorld(atomic.world))throw new Error('initial hash mismatch');
    const startHeap=process.memoryUsage().heapUsed;
    let battleDays=0,maxActiveBattles=0,maxFronts=legacy.world.fronts.length,maxLiveDivisions=500;
    for(let day=0;day<35;day++){
      // Alternate ordering to reduce systematic first-run bias.
      const order=day%2===0?(['legacy','atomic'] as const):(['atomic','legacy'] as const);
      for(const key of order){
        const engine=key==='legacy'?legacy:atomic,start=performance.now();
        engine.stepTick();
        const duration=performance.now()-start;
        if(day>=5)times[key].push(duration);
      }
      if(hashWorld(legacy.world)!==hashWorld(atomic.world))throw new Error(mode+' hash mismatch at day '+day);
      const battles=legacy.world.runtime.activeBattles.size;
      if(battles>0)battleDays++;
      maxActiveBattles=Math.max(maxActiveBattles,battles);
      maxFronts=Math.max(maxFronts,legacy.world.fronts.length);
      maxLiveDivisions=Math.max(maxLiveDivisions,legacy.world.units.filter(u=>!u.destroyed).length);
    }
    const a=legacy.serialize(),b=atomic.serialize();
    if(a.length!==b.length||a.some((v,i)=>v!==b[i]))throw new Error(mode+' save mismatch');
    const stats=(values:number[])=>{
      const s=[...values].sort((a,b)=>a-b);
      return {samples:s.length,p50Ms:s[Math.ceil(s.length*0.5)-1],p95Ms:s[Math.ceil(s.length*0.95)-1],maxMs:s[s.length-1],totalMs:s.reduce((a,b)=>a+b,0)};
    };
    results.push({mode,provinces:pack.provinces.length,countries:pack.countries.length,
      initialDivisions:500,initialFronts:20,finalDivisions:legacy.world.units.filter(u=>!u.destroyed).length,
      finalFronts:legacy.world.fronts.length,finalWars:legacy.world.wars.filter(w=>w.status!=='ended').length,
      battleDays,maxActiveBattles,maxFronts,maxLiveDivisions,
      legacy:stats(times.legacy),atomic:stats(times.atomic),
      combinedHeapDeltaKiB:(process.memoryUsage().heapUsed-startHeap)/1024,
      hashesMatch:true,saveBytesMatch:true,saveBytes:a.length});
  }
  console.log(JSON.stringify({kind:'large-world-tick-bench-v1',warmup:5,measuredDays:30,results},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
