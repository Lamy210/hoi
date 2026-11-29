import {describe,expect,it} from 'vitest';
import {createEngine} from '../../src/engine/engine';
import {applyCommands} from '../../src/engine/core/command';
import {hashWorld} from '../../src/engine/core/hash';
import {techMods} from '../../src/engine/systems/research';
import {equipmentModels} from '../../src/engine/military/equipmentCatalog';
import {creditModelWarehouse,typedWarehouseTotal} from '../../src/engine/systems/modelWarehouse';
import {issuedModelCombatFactor} from '../../src/engine/military/equipmentCombat';
import {forecastProductionLines} from '../../src/engine/systems/production';
import type {Pack} from '../../src/engine/scenario/types';
import {loadTestPack} from '../helpers';

const opts={seed:20261130,playerCountryId:'JPN',difficulty:1 as const};
const modelId='infantry-rifle-1990';
const techId='world-local-test-tech';
function variant(pack:Pack,factor:number):Pack{
  return {...pack,events:[],techs:[{id:techId,cat:'industry',req:[],days:1000000,mods:{factoryOutput:factor}}],
    equipmentModels:(pack.equipmentModels??[]).map(m=>m.id===modelId?{...m,attackFactor:factor,outputFactor:factor}:m)};
}
describe('world-local research and equipment catalogs',()=>{
  it('同じIDで異なる係数を持つworldの研究・生産・装備品質・UIが独立する',async()=>{
    const pack=await loadTestPack();
    const a=createEngine(variant(pack,1),opts);
    const b=createEngine(variant(pack,2),opts);
    for(const e of [a,b]){
      const w=e.world,c=w.playerCountry;
      w.research[c].done.push(techId);
      const u=w.units.find(u=>u.owner===c&&!u.destroyed&&u.infEquipment>0)!;
      expect(u).toBeDefined();
      w.issuedEquipment.push({holder:'unit',holderId:u.id,modelId,quantity:u.infEquipment});
    }
    const aw=a.world,bw=b.world,ac=aw.playerCountry,bc=bw.playerCountry;
    expect(techMods(aw,ac,'factoryOutput')).toBe(1);
    expect(techMods(bw,bc,'factoryOutput')).toBe(2);
    const au=aw.units.find(u=>u.id===aw.issuedEquipment[0].holderId)!;
    const bu=bw.units.find(u=>u.id===bw.issuedEquipment[0].holderId)!;
    expect(issuedModelCombatFactor(aw,au,'attack')).toBe(1);
    expect(issuedModelCombatFactor(bw,bu,'attack')).toBeGreaterThan(1);
    const output=(w:typeof aw)=>forecastProductionLines(w,w.playerCountry).find(l=>l.modelId===modelId)?.estimatedDailyOutput??0;
    expect(output(aw)).toBeGreaterThan(0);
    expect(output(bw)).toBeGreaterThan(output(aw));
    expect(a.getUiSnapshot(0).equipmentModels.find(m=>m.id===modelId)?.outputFactor).toBe(1);
    expect(b.getUiSnapshot(0).equipmentModels.find(m=>m.id===modelId)?.outputFactor).toBe(2);
  });
  it('空カタログの生成後も既存worldの倉庫と研究コマンドが機能する',async()=>{
    const pack=await loadTestPack();
    const a=createEngine(variant(pack,1),opts);
    const empty=createEngine({...pack,events:[],techs:[],equipmentModels:[]},opts);
    const w=a.world,c=w.playerCountry;
    expect(equipmentModels(empty.world)).toEqual([]);
    expect(equipmentModels(w).some(m=>m.id===modelId)).toBe(true);
    creditModelWarehouse(w,c,modelId,1);
    expect(typedWarehouseTotal(w,c,'infantry')).toBe(1);
    expect(()=>creditModelWarehouse(empty.world,c,modelId,1)).toThrow('unknown warehouse model');
    const cmd={issuer:'player',seq:1,type:'startResearch',p:{techId}};
    expect(applyCommands(w,[cmd])[0].ok).toBe(true);
    expect(applyCommands(empty.world,[cmd])[0].reason).toBe('noTech');
    a.stepTick();empty.stepTick();
    expect(w.research[c].active.some(x=>x.id===techId&&x.progress>0)).toBe(true);
  });
  it('別world生成後のセーブ復元が元のカタログとhashを保持する',async()=>{
    const pack=await loadTestPack();
    const a=createEngine(variant(pack,1),opts);
    const h=hashWorld(a.world),saved=a.serialize();
    createEngine(variant(pack,2),opts);
    expect(a.loadFrom(saved).ok).toBe(true);
    expect(hashWorld(a.world)).toBe(h);
    expect(a.getUiSnapshot(0).equipmentModels.find(m=>m.id===modelId)?.attackFactor).toBe(1);
    expect(a.getUiSnapshot(0).techs.find(t=>t.id===techId)?.mods.factoryOutput).toBe(1);
  });
  it('構築後の入力packの変更は既存worldのカタログを書き換えない',async()=>{
    const pack=variant(await loadTestPack(),1);
    const a=createEngine(pack,opts);
    pack.techs[0].mods.factoryOutput=5;
    pack.equipmentModels!.find(m=>m.id===modelId)!.attackFactor=5;
    expect(a.getUiSnapshot(0).techs[0].mods.factoryOutput).toBe(1);
    expect(equipmentModels(a.world).find(m=>m.id===modelId)?.attackFactor).toBe(1);
  });
});
