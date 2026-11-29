import { describe, expect, it } from 'vitest';
import { createEngine } from '../../src/engine/engine';
import { hashWorld } from '../../src/engine/core/hash';
import { civilFromDays, daysFromCivil } from '../../src/engine/clock/date';
import { startWar } from '../../src/engine/military/war';
import type { EventDef, Pack } from '../../src/engine/scenario/types';
import { loadTestPack } from '../helpers';

const opts = {seed: 20261130, playerCountryId: 'JPN', difficulty: 1 as const};
const withEvents = (pack: Pack, events: EventDef[]): Pack => ({...pack, events});
function dateEvent(pack: Pack, id: string, offset: number): EventDef {
  const [y,m,d] = pack.manifest.epoch;
  const date = civilFromDays(daysFromCivil(y,m,d)+offset);
  return {id, trigger:{type:'date', y:date.y, m:date.m, d:date.d}, effects:[]};
}

describe('world-local scenario events', () => {
  it('空・異なるパック・同一パックの交互実行で発火履歴が混入しない', async () => {
    const pack = await loadTestPack();
    const empty = createEngine(withEvents(pack,[]),opts);
    const packA = withEvents(pack,[dateEvent(pack,'only-a',1)]);
    const packB = withEvents(pack,[dateEvent(pack,'only-b',2)]);
    const a = createEngine(packA,opts);
    const b = createEngine(packB,opts);
    const a2 = createEngine(packA,opts);
    empty.stepTick();a.stepTick();b.stepTick();a2.stepTick();
    expect(empty.world.firedEvents).toEqual([]);
    expect(a.world.firedEvents).toEqual(['only-a']);
    expect(b.world.firedEvents).toEqual([]);
    b.stepTick();a.stepTick();empty.stepTick();a2.stepTick();
    expect(empty.world.firedEvents).toEqual([]);
    expect(b.world.firedEvents).toEqual(['only-b']);
    expect(a.world.firedEvents).toEqual(['only-a']);
    expect(hashWorld(a.world)).toBe(hashWorld(a2.world));
  });

  it('別パック生成後のロードでも自分の未発火定義を使用する', async () => {
    const pack = await loadTestPack();
    const a = createEngine(withEvents(pack,[dateEvent(pack,'after-load-a',2)]),opts);
    a.stepTick();
    const saved = a.serialize();
    const b = createEngine(withEvents(pack,[dateEvent(pack,'after-load-b',2)]),opts);
    const loaded = a.loadFrom(saved);
    expect(loaded.ok).toBe(true);
    b.stepTick();a.stepTick();b.stepTick();
    expect(a.world.firedEvents).toEqual(['after-load-a']);
    expect(b.world.firedEvents).toEqual(['after-load-b']);
  });

  it('開戦の非一致定義が後続の一致定義を消費せず同じ戦争で再発火しない', async () => {
    const pack = await loadTestPack();
    const event = (id:string,countries:string[]):EventDef => ({
      id,once:false,trigger:{type:'warStart',countries},effects:[]
    });
    const engine = createEngine(withEvents(pack,[
      event('nonmatch',['JPN']),event('match-a',['KOR']),event('match-b',['PRK'])
    ]),opts);
    const w = engine.world;
    const prk = w.countries.id.indexOf('PRK'),kor=w.countries.id.indexOf('KOR');
    const war = startWar(w,prk,kor,true);
    engine.stepTick();
    expect(w.firedEvents).toEqual(['match-a','match-b']);
    expect(w.runtime.seenWars.has(war.id)).toBe(true);
    const saved = engine.serialize();
    expect(engine.loadFrom(saved).ok).toBe(true);
    engine.stepTick();
    expect(w.firedEvents).toEqual(['match-a','match-b']);
  });

  it('同一tickに複数の新規戦争があっても同一イベントは1回だけ発火する',async()=>{
    const pack=await loadTestPack();
    const engine=createEngine(withEvents(pack,[{id:'any-war',once:false,trigger:{type:'warStart'},effects:[]}]),opts);
    const w=engine.world;
    const j=w.countries.id.indexOf('JPN'),k=w.countries.id.indexOf('KOR'),p=w.countries.id.indexOf('PRK');
    const first=startWar(w,j,k,true),second=startWar(w,p,k,true);
    engine.stepTick();
    expect(w.firedEvents).toEqual(['any-war']);
    expect(w.runtime.seenWars.has(first.id)).toBe(true);
    expect(w.runtime.seenWars.has(second.id)).toBe(true);
    engine.stepTick();
    expect(w.firedEvents).toEqual(['any-war']);
  });
});
