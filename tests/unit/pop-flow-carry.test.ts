import {describe,it,expect} from 'vitest';
import {planPopulationFlows,POP_RATE_SCALE,type PopulationFlowCarry} from '../../src/engine/core/popFlowCarry';

describe('integer population flow carry',()=>{
  it('accumulates small monthly flows without stochastic drift',()=>{
    let carries:PopulationFlowCarry[]=[],total=0;
    for(let month=0;month<12;month++){
      const result=planPopulationFlows(carries,[{streamId:'birth:A',openingCount:25,ratePpm:10_000}]);
      total+=result.flows[0].count;
      carries=result.carries;
      expect(total).toBe(Math.floor((month+1)/4));
    }
    expect(total).toBe(3);
    expect(carries).toEqual([{streamId:'birth:A',remainder:0}]);
  });
  it('isolates streams, retains dormant carry and never invents flows from empty stock',()=>{
    const previous=[{streamId:'death:A',remainder:999_999},{streamId:'age:B',remainder:500_000}];
    const inputs=[{streamId:'birth:A',openingCount:3,ratePpm:500_000},
      {streamId:'death:A',openingCount:0,ratePpm:POP_RATE_SCALE}];
    const snapshot=structuredClone({previous,inputs});
    const result=planPopulationFlows(previous,inputs);
    expect(result.flows).toEqual([{streamId:'birth:A',count:1,remainder:500_000},
      {streamId:'death:A',count:0,remainder:999_999}]);
    expect(result.carries).toEqual([{streamId:'age:B',remainder:500_000},
      {streamId:'birth:A',remainder:500_000},{streamId:'death:A',remainder:999_999}]);
    expect(planPopulationFlows([...previous].reverse(),[...inputs].reverse())).toEqual(result);
    expect({previous,inputs}).toEqual(snapshot);
  });
  it('uses exact integer arithmetic at the safe-integer boundary',()=>{
    const n=Number.MAX_SAFE_INTEGER;
    const result=planPopulationFlows([{streamId:'x',remainder:999_999}],
      [{streamId:'x',openingCount:n,ratePpm:999_999}]);
    const exact=BigInt(n)*999_999n+999_999n;
    expect(result.flows[0].count).toBe(Number(exact/1_000_000n));
    expect(result.flows[0].remainder).toBe(Number(exact%1_000_000n));
    expect(planPopulationFlows([{streamId:'x',remainder:999_999}],
      [{streamId:'x',openingCount:n,ratePpm:POP_RATE_SCALE}]).flows[0].count).toBe(n);
  });
  it('rejects invalid and duplicate inputs atomically',()=>{
    const x={streamId:'x',openingCount:10,ratePpm:10_000};
    const carries=[{streamId:'x',remainder:2}];
    for(const invalid of [{...x,openingCount:-1},{...x,openingCount:NaN},
      {...x,openingCount:0.5},{...x,ratePpm:-1},{...x,ratePpm:1_000_001},
      {...x,ratePpm:0.5},{...x,streamId:''}]){
      expect(()=>planPopulationFlows(carries,[x,invalid])).toThrow(RangeError);
      expect(()=>planPopulationFlows(carries,[invalid])).toThrow(RangeError);
    }
    expect(()=>planPopulationFlows(carries,[x,x])).toThrow(RangeError);
    expect(()=>planPopulationFlows([...carries,...carries],[x])).toThrow(RangeError);
    expect(()=>planPopulationFlows([{streamId:'x',remainder:POP_RATE_SCALE}],[x])).toThrow(RangeError);
    expect(carries).toEqual([{streamId:'x',remainder:2}]);
  });
});
