import {describe,it,expect} from 'vitest';
import {createTestEngine} from '../helpers';
import {controlledPopulation,FOOD_DEMAND_PER_POP,CONSUMER_DEMAND_PER_POP,tickTrade,updatePrices} from '../../src/engine/systems/economy';

import {creditModelWarehouse} from '../../src/engine/systems/modelWarehouse';

describe('実ゲーム市場の統合ルール',()=>{
  it('資金不足でも実約定量だけを移し、資金と食料を保存する',async()=>{
    const e=await createTestEngine(),w=e.world;
    const a=w.countries.id.indexOf('JPN'),b=w.countries.id.indexOf('KOR');
    w.wars=[];w.treaties=[];
    for(let c=0;c<w.countries.count;c++){
      w.countries.alive[c]=c===a||c===b;
      w.foodStock[c]=controlledPopulation(w,c)*FOOD_DEMAND_PER_POP*10;
      w.consumerStock[c]=controlledPopulation(w,c)*CONSUMER_DEMAND_PER_POP*10;
      w.treasury[c]=0;
      w.prices[2][c]=1;
      w.countries.infEquipmentStock[c]=0;
      w.countries.artEquipmentStock[c]=0;
    }
    w.modelStock=[];
    w.foodStock[a]+=100;
    w.foodStock[b]-=100;
    w.treasury[b]=5;
    const before=[w.foodStock[a],w.foodStock[b]];
    tickTrade(w);
    expect(w.foodStock[a]).toBeCloseTo(before[0]-5);
    expect(w.foodStock[b]).toBeCloseTo(before[1]+5);
    expect(w.treasury[a]).toBe(5);
    expect(w.treasury[b]).toBe(0);
  });
  it('協定と複数買手でも売注文を二重使用しない',async()=>{
    const e=await createTestEngine(),w=e.world;
    const a=w.countries.id.indexOf('JPN'),b=w.countries.id.indexOf('KOR'),c=w.countries.id.indexOf('PRK');
    w.wars=[];w.treaties=[b,c].map((buyer,i)=>({id:i+1,type:'trade',a:Math.min(a,buyer),b:Math.max(a,buyer),startTick:0,expiryTick:-1,status:'active',proposer:a}));
    for(let i=0;i<w.countries.count;i++){
      w.countries.alive[i]=[a,b,c].includes(i);
      w.foodStock[i]=controlledPopulation(w,i)*FOOD_DEMAND_PER_POP*10;
      w.consumerStock[i]=controlledPopulation(w,i)*CONSUMER_DEMAND_PER_POP*10;
      w.prices[2][i]=1;
      w.treasury[i]=0;
      w.countries.infEquipmentStock[i]=0;
      w.countries.artEquipmentStock[i]=0;
    }
    w.modelStock=[];
    w.foodStock[a]+=100;
    w.foodStock[b]-=100;w.foodStock[c]-=100;
    w.treasury[b]=1000;w.treasury[c]=1000;
    const before=w.foodStock[a],sum=w.foodStock.reduce((x,y)=>x+y,0);
    tickTrade(w);
    expect(before-w.foodStock[a]).toBeCloseTo(45);
    expect(w.foodStock.reduce((x,y)=>x+y,0)).toBeCloseTo(sum);
    expect(w.treasury[a]).toBeCloseTo(45);
  });
  it('通常枠を先に使っても協定先に残る拡張枠は最大15',async()=>{
    const e=await createTestEngine(),w=e.world;
    const a=w.countries.id.indexOf('JPN'),b=w.countries.id.indexOf('KOR'),c=w.countries.id.indexOf('PRK');
    w.wars=[];w.treaties=[{id:1,type:'trade',a:Math.min(a,c),b:Math.max(a,c),startTick:0,expiryTick:-1,status:'active',proposer:a}];
    w.modelStock=[];
    for(let i=0;i<w.countries.count;i++){
      w.countries.alive[i]=[a,b,c].includes(i);
      w.foodStock[i]=controlledPopulation(w,i)*FOOD_DEMAND_PER_POP*10;
      w.consumerStock[i]=controlledPopulation(w,i)*CONSUMER_DEMAND_PER_POP*10;
      w.prices[2][i]=i===b?2:1;
      w.treasury[i]=i===a?0:1000;
      w.countries.infEquipmentStock[i]=0;w.countries.artEquipmentStock[i]=0;
    }
    w.foodStock[a]+=100;w.foodStock[b]-=100;w.foodStock[c]-=100;
    const before=w.foodStock.slice(),money=w.treasury.reduce((s,x)=>s+x,0);
    tickTrade(w);
    expect(w.foodStock[b]-before[b]).toBeCloseTo(30);
    expect(w.foodStock[c]-before[c]).toBeCloseTo(15);
    expect(before[a]-w.foodStock[a]).toBeCloseTo(45);
    expect(w.treasury.reduce((s,x)=>s+x,0)).toBeCloseTo(money);
  });
  it('装備の輸入注文が成立し型番を保持するが戦争中は遮断される',async()=>{
    const e=await createTestEngine(),w=e.world;
    const b=w.units.find(u=>!u.destroyed)!.owner;
    const a=w.countries.alive.findIndex((alive,i)=>alive&&i!==b);
    w.wars=[];w.treaties=[];w.modelStock=[];
    for(let i=0;i<w.countries.count;i++){
      w.countries.alive[i]=i===a||i===b;
      w.treasury[i]=i===b?10:0;
      w.foodStock[i]=controlledPopulation(w,i)*FOOD_DEMAND_PER_POP*10;
      w.consumerStock[i]=controlledPopulation(w,i)*CONSUMER_DEMAND_PER_POP*10;
      w.countries.infEquipmentStock[i]=0;w.countries.artEquipmentStock[i]=0;
      w.prices[0][i]=1;
    }
    const target=w.units.filter(u=>u.owner===a&&!u.destroyed).length*1000;
    w.countries.infEquipmentStock[a]=target+1000;
    creditModelWarehouse(w,a,'infantry-rifle-1990',target+1000);
    w.wars.push({id:1,aggressor:a,defender:b,startTick:0,cb:true,status:'active',
      offeredBy:-1,offerType:-1,offerDemands:[],endTick:-1,contrib:{}});
    tickTrade(w);
    expect(w.countries.infEquipmentStock[b]).toBe(0);
    expect(w.treasury[b]).toBe(10);
    w.wars=[];
    tickTrade(w);
    expect(w.countries.infEquipmentStock[b]).toBe(10);
    expect(w.modelStock.find(r=>r.country===b&&r.modelId==='infantry-rifle-1990')?.quantity).toBe(10);
    expect(w.treasury[b]).toBe(0);
    expect(w.treasury[a]).toBe(10);
  });
  it('生産ライン停止中の供給予測を価格に反映する',async()=>{
    const e=await createTestEngine(),w=e.world,c=w.units.find(u=>!u.destroyed)!.owner;
    w.productionMode[c]='lines';
    w.productionLines=w.productionLines.filter(l=>l.country!==c);
    w.prices[0][c]=1;
    updatePrices(w);
    expect(w.prices[0][c]).toBe(2.5);
  });
  it('供給不能な軍需品の価格が上がる',async()=>{
    const e=await createTestEngine(),w=e.world;
    const c=w.units.find(u=>!u.destroyed)!.owner;
    w.countries.milFactories[c]=0;
    w.prices[0][c]=1;
    updatePrices(w);
    expect(w.prices[0][c]).toBe(2.5);
  });
});
