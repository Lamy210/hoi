import {describe,expect,it} from 'vitest';
import {decode,encode} from '@msgpack/msgpack';
import {createEngine} from '../../src/engine/engine';
import {hashWorld} from '../../src/engine/core/hash';
import {scenarioFingerprint,packFingerprint} from '../../src/engine/scenario/loader';
import {deserializeWorld,serializeWorld,savePayloadChecksum,SAVE_SCHEMA_VERSION,type SaveHeader} from '../../src/engine/save/serialize';
import type {Pack} from '../../src/engine/scenario/types';
import {loadTestPack} from '../helpers';

const opts={seed:20261130,playerCountryId:'JPN',difficulty:1 as const};
type Blob={header:SaveHeader;stores:Record<string,unknown>;payloadChecksum:number};
describe('save scenario content identity',()=>{
  it('rejects same-ID pack variants including previously untracked fields',async()=>{
    const pack=await loadTestPack();
    const e=createEngine(pack,opts),saved=e.serialize(),before=hashWorld(e.world);
    const changes:((p:Pack)=>void)[]=[
      p=>{p.techs[0].days++},
      p=>{p.equipmentModels![0].attackFactor+=0.1},
      p=>{p.events[0].once=!p.events[0].once},
      p=>{p.countries[0].milFactories++},
      p=>{p.edges[0].km++},
      p=>{p.manifest.daysPerMonth++},
      p=>{const key=Object.keys(p.relations)[0];p.relations[key]=p.relations[key]===0?1:0},
      p=>{p.provinces[0].centroid[0]+=0.1},
    ];
    for(const change of changes){
      const variant=structuredClone(pack);change(variant);
      expect(packFingerprint(variant)).toBe(packFingerprint(pack));
      expect(scenarioFingerprint(variant)).not.toBe(scenarioFingerprint(pack));
      const other=createEngine(variant,opts),h=hashWorld(other.world);
      expect(other.loadFrom(saved)).toEqual({ok:false,violations:['scenario content changed since save']});
      expect(hashWorld(other.world)).toBe(h);
      expect(hashWorld(e.world)).toBe(before);
    }
  });
  it('normalizes object keys and transport metadata but not array order',async()=>{
    const pack=await loadTestPack();
    const reordered=structuredClone(pack);
    reordered.techs=reordered.techs.map(t=>Object.fromEntries(Object.entries(t).reverse()) as unknown as typeof t);
    reordered.baseUrl='https://example.invalid/pack/';
    delete reordered.verifiedChecksums;
    expect(scenarioFingerprint(reordered)).toBe(scenarioFingerprint(pack));
    const e=createEngine(pack,opts);
    expect(deserializeWorld(e.serialize(),reordered).violations).toEqual([]);
    reordered.techs.reverse();
    expect(scenarioFingerprint(reordered)).not.toBe(scenarioFingerprint(pack));
    const relationOrder={...pack,relations:Object.fromEntries(Object.entries(pack.relations).reverse())};
    expect(scenarioFingerprint(relationOrder)).not.toBe(scenarioFingerprint(pack));
  });
  it('requires scenario fingerprint from v22 and migrates a genuine v21-shaped header',async()=>{
    const pack=await loadTestPack();
    const e=createEngine(pack,opts),saved=e.serialize();
    const old=decode(saved) as Blob;
    expect(old.header.v).toBe(SAVE_SCHEMA_VERSION);
    expect(old.header.scenarioFingerprint).toBe(scenarioFingerprint(pack));
    delete old.header.scenarioFingerprint;
    old.payloadChecksum=savePayloadChecksum(old.header,old.stores);
    expect(deserializeWorld(encode(old),pack).violations).toContain('scenario content changed since save');
    old.header.v=21;
    delete old.header.rulesetVersion;
    old.payloadChecksum=savePayloadChecksum(old.header,old.stores);
    expect(e.loadFrom(encode(old)).ok).toBe(true);
    expect((decode(e.serialize()) as Blob).header.scenarioFingerprint).toBe(scenarioFingerprint(pack));
  });
  it('pins input pack and refuses saving world under another scenario identity',async()=>{
    const pack=await loadTestPack();
    const e=createEngine(pack,opts),saved=e.serialize();
    const original=scenarioFingerprint(pack);
    pack.techs[0].days++;
    expect(scenarioFingerprint(e.pack)).toBe(original);
    expect(e.serialize()).toEqual(saved);
    expect(()=>serializeWorld(e.world,pack)).toThrow('scenario changed since world creation');
    e.pack.techs[0].days++;
    expect(()=>e.serialize()).toThrow('scenario changed since world creation');
    expect(e.loadFrom(saved).ok).toBe(false);
    e.pack.techs[0].days=NaN;
    expect(e.loadFrom(saved)).toEqual({ok:false,violations:['invalid scenario content']});
  });
});
