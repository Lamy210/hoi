// 研究システム（phase3-research-tree）。技術ツリーはパックtechs.json（データ駆動）。
// 研究力 = (GDP/100000＋milFactories×0.02)×(0.5＋識字率×0.5)×(0.6＋安定度×0.4)×教育倍率。
import type { WorldState } from '../core/state';
import { registerSystem } from '../core/scheduler';
import { civilFromDays } from '../clock/date';
import type { Pack, TechDef } from '../scenario/types';
import { staffedResearchBase } from './labor';

export const MAX_ACTIVE_RESEARCH = 2;
export const TECH_MOD_KEYS = ['factoryOutput', 'orgRegen', 'supplyRadius', 'researchRate', 'living', 'infantryAttack', 'infantryDefense', 'artilleryAttack'] as const;
export type TechModKey = (typeof TECH_MOD_KEYS)[number];

/** シナリオ固有の技術定義。呼び出し元worldの参照のみ。 */
export function techDefs(w: WorldState): readonly TechDef[] {
  return w.runtime.techDefs;
}

/** 完了技術の修飾子の一元参照点（他システムは参照のみ・spec） */
export function techMods(w: WorldState, country: number, key: TechModKey): number {
  const st = w.research[country];
  if (!st) return 0;
  let total = 0;
  for (const id of st.done) {
    const def = techDefs(w).find((t) => t.id === id);
    if (def && def.mods[key]) total += def.mods[key];
  }
  return total;
}

/** Research ahead of its historical year is slower, but never blocked. Pure and date-driven. */
export function researchEraPenalty(currentYear: number, techYear?: number): number {
  if (techYear === undefined || techYear <= currentYear) return 1;
  return Math.min(4, 1 + (techYear - currentYear) * 0.35);
}

export function researchPointsPerDay(w: WorldState, c: number): number {
  const base = w.gdp[c] / 100000 + w.countries.milFactories[c] * 0.02;
  const literacy = 0.5 + w.literacy[c] * 0.5;
  const stability = 0.6 + w.stability[c] * 0.4;
  const edu = 0.5 + w.budgetEdu[c]; // 0.5〜1.5倍
  return staffedResearchBase(w,c,base) * literacy * stability * edu * (1 + techMods(w, c, 'researchRate'));
}

export interface ResearchAllocation {
  id: string;
  allocatedRP: number;
  eraPenalty: number;
  progressPerDay: number;
}

/** Start-of-phase budget. Equal shares; no intra-day redistribution.
 * Also used by UI as an estimate from the current snapshot, not a guarantee.
 */
export function researchBudget(w: WorldState, c: number, year: number): {totalRP:number; allocations:ResearchAllocation[]} {
  const totalRP = w.countries.alive[c] ? researchPointsPerDay(w,c) : 0;
  const defs = new Map(techDefs(w).map(t=>[t.id,t]));
  const eligible = w.research[c].active.filter(a=>defs.has(a.id));
  const share = eligible.length ? totalRP/eligible.length : 0;
  const allocations = eligible.map(a=>{
    const eraPenalty = researchEraPenalty(year,defs.get(a.id)!.year);
    return {id:a.id,allocatedRP:share,eraPenalty,progressPerDay:share/eraPenalty};
  });
  return {totalRP,allocations};
}

export function registerResearchSystem(): void {
  registerSystem({
    name: 'research',
    cadence: 'daily',
    fn: (w) => {
      const currentYear = civilFromDays(w.epochDays + w.tick).y;
      for (let c = 0; c < w.countries.count; c++) {
        if (!w.countries.alive[c]) continue;
        const st = w.research[c];
        const {allocations} = researchBudget(w,c,currentYear);
        const byId = new Map(allocations.map(a=>[a.id,a]));
        for (const act of st.active) {
          const def = techDefs(w).find((t) => t.id === act.id);
          const allocation = byId.get(act.id);
          if (!def || !allocation) continue;
          act.progress += allocation.progressPerDay;
          if (act.progress >= def.days) {
            st.done.push(act.id);
          }
        }
        const before = st.active.length;
        st.active = st.active.filter((a) => {
          const def = techDefs(w).find((t) => t.id === a.id);
          return def ? a.progress < def.days : false;
        });
        if (st.active.length !== before) {
          // 完了: 空いた枠に待機はなし（ユーザー/AIが次を開始）
        }
      }
    },
  });
}

export function extractPackTechs(pack: Pack): TechDef[] {
  return pack.techs ?? [];
}
