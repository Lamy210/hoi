import {describe,it,expect} from 'vitest';
import {accrueHourCredit,hoursPerBatch} from '../../src/ui/hourPacing';
import {displaySegmentFraction} from '../../src/ui/maprender/unitMotion';
describe('hour pacing',()=>{
  it('bounds batches and backlog, preserving the target day rate',()=>{
    expect([0,1,2,4,8].map(hoursPerBatch)).toEqual([0,4,8,16,24]);
    expect(accrueHourCredit(0,1,1/6)).toBeCloseTo(4);
    expect(accrueHourCredit(20,8,1)).toBe(24);
    expect(accrueHourCredit(20,0,1)).toBe(0);
    expect(displaySegmentFraction(0,2,1,10000,4/24)).toBeCloseTo(1/12);
  });
});
