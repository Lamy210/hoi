import {describe,it,expect} from 'vitest';
import {decode,encode} from '@msgpack/msgpack';
import {createEngine} from '../../src/engine/engine';
import {loadTestPack} from '../helpers';
import {netPopulationChange,ownedPopulationTotals,assertPopulationIntegrity} from '../../src/engine/core/populationLedger';
import {hashWorld} from '../../src/engine/core/hash';
import {savePayloadChecksum,type SaveHeader} from '../../src/engine/save/serialize';
import {startWar,endWar} from '../../src/engine/military/war';
import {tickPopulation} from '../../src/engine/systems/population';

const opts={seed:20261130,playerCountryId:'JPN',difficulty:1 as const,atomicTicks:true};
type Blob={header:SaveHeader;stores:Record<string,any>;payloadChecksum:number};
const rewrite=(b:Blob)=>{b.payloadChecksum=savePayloadChecksum(b.header,b.stores);return encode(b);};
describe('integer regional population',()=>{
  it('keeps every province and national total integral each day, across save and reload',async()=>{
    const pack=await loadTestPack(),a=createEngine(pack,opts),b=createEngine(pack,opts);
    for(let day=0;day<40;day++){
      assertPopulationIntegrity(a.world);
      a.stepTick();b.stepTick();
      expect(hashWorld(a.world)).toBe(hashWorld(b.world));
      expect(a.world.countries.population).toEqual(ownedPopulationTotals(a.world));
      expect(a.getUiSnapshot(0).populationByProvince).toEqual(a.world.prov.population);
      if(day===19)expect(b.loadFrom(a.serialize()).ok).toBe(true);
    }
    expect(a.serialize()).toEqual(b.serialize());
  });
  it('uses signed independent deterministic rounding without permanently freezing small populations',()=>{
    const positive=Array.from({length:1000},(_,tick)=>netPopulationChange(1000,0.0001,123,tick,'P'));
    const negative=Array.from({length:1000},(_,tick)=>netPopulationChange(1000,-0.0001,123,tick,'P'));
    expect(positive.every(n=>n===0||n===1)).toBe(true);
    expect(negative.every(n=>n===0||n===-1)).toBe(true);
    expect(positive.reduce((s,n)=>s+n,0)).toBeGreaterThan(0);
    expect(negative.reduce((s,n)=>s+n,0)).toBeLessThan(0);
    expect(positive).toEqual(Array.from({length:1000},(_,tick)=>netPopulationChange(1000,0.0001,123,tick,'P')));
    expect(netPopulationChange(0,0.1,1,1,'P')).toBe(0);
    expect(netPopulationChange(100,-1,1,1,'P')).toBe(-100);
    expect(()=>netPopulationChange(Number.MAX_SAFE_INTEGER,1,1,1,'P')).toThrow();
  });
  it('occupation preserves population; cession changes only the owning country total',async()=>{
    const e=createEngine(await loadTestPack(),opts),w=e.world,c=w.playerCountry,enemy=w.countries.id.indexOf('KOR');
    const p=w.countries.capital[enemy],n=w.prov.population[p];
    const war=startWar(w,c,enemy,true);
    w.prov.controller[p]=c;
    tickPopulation(w);
    expect(w.prov.population[p]).toBe(n);
    const before=w.countries.population.slice(),worldSum=before.reduce((s,x)=>s+x,0);
    endWar(w,war,'demand',[p],c);
    expect(w.prov.population[p]).toBe(n);
    expect(w.countries.population[c]).toBe(before[c]+n);
    expect(w.countries.population[enemy]).toBe(before[enemy]-n);
    expect(w.countries.population.reduce((s,x)=>s+x,0)).toBe(worldSum);
    assertPopulationIntegrity(w);
  });
  it('rejects current fractional or inconsistent populations even with recomputed checksums and hashes',async()=>{
    const e=createEngine(await loadTestPack(),opts),w=e.world,saved=e.serialize(),before=hashWorld(w);
    const bad=decode(saved) as Blob;
    w.prov.population[0]+=.5;
    bad.stores.prov.population[0]=w.prov.population[0];
    bad.header.integrity=hashWorld(w);
    expect(()=>e.serialize()).toThrow('invalid province population');
    w.prov.population[0]-=.5;
    expect(e.loadFrom(rewrite(bad)).ok).toBe(false);
    expect(hashWorld(w)).toBe(before);
    const mismatch=decode(saved) as Blob;
    w.countries.population[0]++;
    mismatch.stores.countries.population[0]=w.countries.population[0];
    mismatch.header.integrity=hashWorld(w);
    w.countries.population[0]--;
    expect(e.loadFrom(rewrite(mismatch)).violations).toContain('country population does not match owned provinces');
    expect(e.serialize()).toEqual(saved);
  });
  it('migrates legacy fractional province data only after old hash verification',async()=>{
    const e=createEngine(await loadTestPack(),opts),w=e.world,saved=e.serialize();
    const old=decode(saved) as Blob;
    old.header.v=22;delete old.header.rulesetVersion;
    const original=w.prov.population[0];
    w.prov.population[0]+=.6;
    old.stores.prov.population[0]=w.prov.population[0];
    old.header.integrity=hashWorld(w);
    w.prov.population[0]=original;
    expect(e.loadFrom(rewrite(old)).ok).toBe(true);
    expect(w.prov.population[0]).toBe(original+1);
    assertPopulationIntegrity(w);
    expect(e.loadFrom(e.serialize()).ok).toBe(true);
  });
});
