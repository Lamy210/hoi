import type { EquipmentModelDef } from '../scenario/types';
import type { WorldState } from '../core/state';

/** Scenario-local model definitions; no additional physical stocks. */
export function equipmentModels(w: WorldState): readonly EquipmentModelDef[] {
  return w.runtime.equipmentModels;
}
export function availableEquipmentModels(models: readonly EquipmentModelDef[], researched: readonly string[]): EquipmentModelDef[] {
  const done = new Set(researched);
  return models.filter(m => !m.unlockTechId || done.has(m.unlockTechId));
}
