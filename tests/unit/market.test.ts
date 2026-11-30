import {describe,it,expect} from 'vitest';
import {affordableTrade,smoothedPrice} from '../../src/engine/core/market';

describe('共通市場ルール',()=>{
  it('供給ゼロなら上昇、需要ゼロなら下降、両方ゼロなら維持',()=>{
    expect(smoothedPrice(1,1,5,0,0.5)).toBe(2.5);
    expect(smoothedPrice(1,1,0,5,0.5)).toBe(0.625);
    expect(smoothedPrice(1,2,0,0,0.5)).toBe(2);
  });
  it('現金・在庫・注文の全制約を満たし整数モードのみ切り捨てる',()=>{
    expect(affordableTrade(30,100,5,1)).toEqual({quantity:5,paid:5});
    expect(affordableTrade(30,1.5,10,2)).toEqual({quantity:1.5,paid:3});
    expect(affordableTrade(30,1.5,10,2,true)).toEqual({quantity:1,paid:2});
    expect(affordableTrade(1,1,1-1e-10,1,true)).toEqual({quantity:0,paid:0});
  });
  it('不正値を拒否する',()=>{
    expect(()=>affordableTrade(1,1,1,0)).toThrow();
    expect(()=>affordableTrade(1,NaN,1,1)).toThrow();
    expect(()=>smoothedPrice(1,1,-1,0,0.5)).toThrow();
  });
});
