import {describe,expect,it} from 'vitest';
import {displaySegmentFraction as fraction} from '../../src/ui/maprender/unitMotion';
describe('visual unit motion',()=>{
  it('interpolates within a day without claiming arrival',()=>{
    expect(fraction(1,4,1,500)).toBe(.375);
    expect(fraction(1,4,2,250)).toBe(.375);
    expect(fraction(1,4,1,10000)).toBe(.5);
    expect(fraction(0,.2,8,1000)).toBe(.999);
  });
  it('uses committed progress when paused and rejects invalid duration',()=>{
    expect(fraction(1,4,0,99999)).toBe(.25);
    expect(fraction(0,0,1,500)).toBe(0);
    expect(fraction(0,Infinity,1,500)).toBe(0);
  });
});
