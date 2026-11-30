// 生産システム v3 — 旧二財配分率または明示的に有効化したモデル別ラインで実生産。
// v17では型番別「国家倉庫内」数量を二財在庫の内訳として追跡。部隊装備は未分類。
// 財市場・価格はPhase 3（economy-system）。配分率 artShare ∈ [0, 0.5]。
import type { WorldState } from '../core/state';
import { registerSystem } from '../core/scheduler';
import { techMods } from './research';
import { industryStaffingFactor } from './labor';
import { lawOutputFactor } from './politics';
import { equipmentModels } from '../military/equipmentCatalog';
import { allocateProductionLines, efficiencyAfterDay, modelDailyOutput, type AllocatedLine } from './equipmentLinePlanner';
import { countryProductionLines, modelUnlocked } from './productionLineState';
import { recordModelProduction } from './modelProductionLedger';
import { adjustWarehouse, creditModelWarehouse } from './modelWarehouse';

export const EQUIPMENT_PER_FACTORY_DAY = 2; // 歩兵装備（配分1.0時）
export const ART_PER_FACTORY_DAY = 1.2; // 火砲（配分1.0時）
// 既存importの互換用。自然補充の実装と係数の正本はpopulation.ts。
export { MANPOWER_RATE_MONTHLY } from './population';
export const MAX_ART_SHARE = 0.5;

export function aiEquipmentBonus(w: WorldState, country: number): number {
  if (country === w.playerCountry) return 0;
  if (w.difficulty === 2) return 0.10;
  if (w.difficulty === 1) return 0.05;
  return 0;
}

export interface ProductionLineEstimate extends AllocatedLine {
  /** When the country is in legacy mode this is only a hypothetical output. */
  category: 'infantry'|'artillery'|null;
  unlocked: boolean;
  estimatedDailyOutput: number;
}

/** Side-effect-free per-line forecast. Uses the same formula as live production. */
export function forecastProductionLines(w:WorldState,c:number): ProductionLineEstimate[] {
  const catalog=new Map(equipmentModels(w).map(m=>[m.id,m]));
  const lines=allocateProductionLines(countryProductionLines(w,c),
    w.countries.alive[c] ? w.countries.milFactories[c] : 0).lines;
  const multiplier=w.countries.alive[c]
    ? (1+aiEquipmentBonus(w,c))*lawOutputFactor(w,c)*(1+techMods(w,c,'factoryOutput'))*industryStaffingFactor(w,c)
    : 0;
  return lines.map(line=>{
    const model=catalog.get(line.modelId);
    const unlocked=!!model&&modelUnlocked(w,c,model);
    return {...line,category:model?.category??null,unlocked,
      estimatedDailyOutput:model&&unlocked?modelDailyOutput(line,model,multiplier):0};
  });
}

export function dailyEquipmentOutput(w: WorldState, c: number): { infantry: number; artillery: number } {
  if(!w.countries.alive[c])return {infantry:0,artillery:0};
  if(w.productionMode[c]==='lines'){
    let infantry=0,artillery=0;
    for(const line of forecastProductionLines(w,c)){
      if(line.category==='infantry')infantry+=line.estimatedDailyOutput;
      if(line.category==='artillery')artillery+=line.estimatedDailyOutput;
    }
    return {infantry,artillery};
  }
  const share = w.productionShare[c] ?? 0.2;
  const bonus = aiEquipmentBonus(w, c);
  const lawTech = lawOutputFactor(w, c) * (1 + techMods(w, c, 'factoryOutput')) * industryStaffingFactor(w,c);
  const factories = w.countries.milFactories[c];
  return { infantry: factories * (1 - share) * EQUIPMENT_PER_FACTORY_DAY * (1 + bonus) * lawTech,
    artillery: factories * share * ART_PER_FACTORY_DAY * (1 + bonus) * lawTech };
}

export function registerProductionSystem(): void {
  registerSystem({
    name: 'production',
    cadence: 'daily',
    fn: (w) => {
      for (let c = 0; c < w.countries.count; c++) {
        if (!w.countries.alive[c]) continue;
        const lines=w.productionMode[c]==='lines' ? forecastProductionLines(w,c) : null;
        // Sum in the original line order, same as the public dailyEquipmentOutput().
        const output=lines ? lines.reduce((tot,line)=>{
          if(line.category==='infantry')tot.infantry+=line.estimatedDailyOutput;
          else if(line.category==='artillery')tot.artillery+=line.estimatedDailyOutput;
          return tot;
        },{infantry:0,artillery:0}) : dailyEquipmentOutput(w,c);
        adjustWarehouse(w,c,'infantry',output.infantry);
        adjustWarehouse(w,c,'artillery',output.artillery);
        if(lines){
          // Cumulative manufacturing history and remaining typed warehouse stock
          // are separate ledgers. Model stock is a subset of the two-goods totals.
          recordModelProduction(w,c,lines);
          for(const line of lines)creditModelWarehouse(w,c,line.modelId,line.estimatedDailyOutput);
          for(const allocated of lines){
            if(allocated.allocatedFactories===0||!allocated.unlocked||allocated.estimatedDailyOutput===0)continue;
            const original=w.productionLines.find(l=>l.id===allocated.id)!;
            original.efficiency=efficiencyAfterDay(original.efficiency,allocated.allocatedFactories);
          }
        }
      }
    },
  });
}
