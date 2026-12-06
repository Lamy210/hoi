import {describe,it,expect} from 'vitest';
import {decode,encode} from '@msgpack/msgpack';
import {createEngine} from '../../src/engine/engine';
import {CURRENT_RULESET_VERSION} from '../../src/engine/core/ruleset';
import {hashWorld} from '../../src/engine/core/hash';
import {deserializeWorld,savePayloadChecksum,SAVE_SCHEMA_VERSION,type SaveHeader} from '../../src/engine/save/serialize';
import {loadTestPack} from '../helpers';

const opts={seed:20261130,playerCountryId:'JPN',difficulty:1 as const,atomicTicks:true};
type Blob={header:SaveHeader;stores:Record<string,unknown>;payloadChecksum:number};
const rewrite=(b:Blob)=>{b.payloadChecksum=savePayloadChecksum(b.header,b.stores);return encode(b);};
describe('live ruleset identity',()=>{
  it('pins the current semantics and refuses an altered, missing or unknown ruleset even with a valid CRC',async()=>{
    const pack=await loadTestPack(),e=createEngine(pack,opts);
    e.stepTick();
    const saved=e.serialize(),before=hashWorld(e.world);
    const good=decode(saved) as Blob;
    expect(good.header.v).toBe(SAVE_SCHEMA_VERSION);
    expect(good.header.rulesetVersion).toBe(CURRENT_RULESET_VERSION);
    expect(e.world.runtime.rulesetVersion).toBe(CURRENT_RULESET_VERSION);
    for(const version of [undefined,'orbis-live-future','',null,1]){
      const bad=decode(saved) as Blob;
      if(version===undefined)delete bad.header.rulesetVersion;
      else Object.assign(bad.header,{rulesetVersion:version});
      const data=rewrite(bad);
      expect(deserializeWorld(data,pack).violations).toContain('unsupported ruleset version');
      expect(e.loadFrom(data).ok).toBe(false);
      expect(hashWorld(e.world)).toBe(before);
      expect(e.serialize()).toEqual(saved);
    }
    const other=createEngine(pack,opts);
    expect(other.loadFrom(saved).ok).toBe(true);
    expect(other.world.runtime.rulesetVersion).toBe(CURRENT_RULESET_VERSION);
    other.stepTick();e.stepTick();
    expect(hashWorld(other.world)).toBe(hashWorld(e.world));
  });
  it('migrates genuine v22 headers without inventing historical ruleset identity',async()=>{
    const pack=await loadTestPack(),e=createEngine(pack,opts),saved=e.serialize();
    const old=decode(saved) as Blob;
    old.header.v=22;delete old.header.rulesetVersion;
    const other=createEngine(pack,opts);
    expect(other.loadFrom(rewrite(old)).ok).toBe(true);
    expect(hashWorld(other.world)).toBe(hashWorld(e.world));
    const migrated=decode(other.serialize()) as Blob;
    expect(migrated.header.v).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.header.rulesetVersion).toBe(CURRENT_RULESET_VERSION);
    old.header.rulesetVersion='orbis-live-future';
    expect(other.loadFrom(rewrite(old)).violations).toContain('unsupported ruleset version');
  });
  it('refuses to step or save a world carrying an unsupported ruleset',async()=>{
    const e=createEngine(await loadTestPack(),opts);
    e.queuePlayerCommand(1,'setTaxRate',{rate:0.35});
    const before=hashWorld(e.world);
    e.world.runtime.rulesetVersion='orbis-live-future';
    expect(()=>e.stepTick()).toThrow('world ruleset does not match engine');
    expect(()=>e.serialize()).toThrow('world ruleset does not match engine');
    expect(hashWorld(e.world)).toBe(before);
    expect(e.world.runtime.commandsSinceLastTick).toHaveLength(1);
  });
});
