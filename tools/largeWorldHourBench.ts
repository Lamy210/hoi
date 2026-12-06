// Developer-only synthetic benchmark. No wall-clock CI threshold.
import {performance} from 'node:perf_hooks';
import {hashWorld} from '../src/engine/core/hash';
import {loadTestPack} from '../tests/helpers';
import {makeLargeWorldPack,createLargeWorldEngine} from './largeWorldFixture';
import type {WorldState} from '../src/engine/core/state';
function placeContact(w:WorldState):void{
  // Four artificial border contacts in the synthetic grid, no real geography.
  for(let c=0;c<w.countries.count-1;c++){
    const defender=w.units.find(u=>u.owner===c+1&&!u.destroyed)!;
    const attacker=w.units.find(u=>u.owner===c&&!u.destroyed&&u.frontId<0)!;
    if(!attacker||!defender)throw new Error('contact fixture missing');
    attacker.loc=defender.loc;attacker.path=[];attacker.manualHold=true;defender.path=[];defender.manualHold=true;
  }
}
const stats=(values:number[])=>{
  const s=[...values].sort((a,b)=>a-b);
  return {samples:s.length,p50Ms:s[Math.ceil(s.length*.5)-1],p95Ms:s[Math.ceil(s.length*.95)-1],maxMs:s.at(-1)};
};
async function main(){
  const pack=makeLargeWorldPack(await loadTestPack());
  const results=[];
  for(const mode of ['peace','war'] as const){
    const batch=createLargeWorldEngine(pack,mode,true),single=createLargeWorldEngine(pack,mode,false);
    if(mode==='war'){placeContact(batch.world);placeContact(single.world);}
    const timings:number[]=[],startHeap=process.memoryUsage().heapUsed;
    let maxActiveBattles=0;
    for(let j=0;j<12;j++){
      const start=performance.now();batch.stepHours(4);const elapsed=performance.now()-start;
      if(j>=2)timings.push(elapsed);
      for(let h=0;h<4;h++)single.stepHour();
      if(hashWorld(batch.world)!==hashWorld(single.world))throw new Error(mode+' hourly hash mismatch at batch '+j);
      maxActiveBattles=Math.max(maxActiveBattles,batch.world.runtime.activeBattles.size);
    }
    if(mode==='war'&&maxActiveBattles===0)throw new Error('war benchmark has no contact');
    const a=batch.serialize(),b=single.serialize();
    if(a.length!==b.length||a.some((v,i)=>v!==b[i]))throw new Error(mode+' hour save mismatch');
    results.push({mode,provinces:pack.provinces.length,initialDivisions:500,initialFronts:20,hoursPerBatch:4,totalHours:48,
      maxActiveBattles,timing:stats(timings),heapDeltaKiB:(process.memoryUsage().heapUsed-startHeap)/1024,hashesMatch:true,saveBytesMatch:true});
  }
  console.log(JSON.stringify({kind:'large-world-hour-benchmark-v1',warmupBatches:2,results},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
