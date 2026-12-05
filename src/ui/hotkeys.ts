// キーボードショートカット（game-ui仕様）: Space=一時停止、1-5=速度、M=モード巡回、
// Ctrl+S=クイックセーブ、Esc=パネルを閉じる、F=州検索、?=ショートカット一覧
import { useEffect } from 'react';
import { appStore } from './store';
import {engineClient} from './engineClient';

const MODES = ['political', 'terrain', 'supply'] as const;
const SPEEDS = [0, 1, 2, 4, 8];

export function useHotkeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if(e.defaultPrevented||e.repeat||e.isComposing)return;
      const target = e.target as Element | null;
      if (target?.closest('input,textarea,select,[contenteditable]')) return;
      const st = appStore.get();
      if (st.screen !== 'game') return;
      const quickSave=(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s';
      if((e.ctrlKey||e.metaKey||e.altKey)&&!quickSave)return;
      if (e.code === 'Space') {
        e.preventDefault();
        appStore.set({ speed: st.speed === 0 ? 1 : 0 });
      } else if (e.key >= '1' && e.key <= '5') {
        const idx = Number(e.key) - 1;
        appStore.set({ speed: SPEEDS[idx] });
      } else if (e.key.toLowerCase()==='h'&&!st.panel&&st.snap&&!st.pendingCommands){
        const ids=st.selection.unitIds??(st.selection.unitId===null?[]:[st.selection.unitId]);
        const chosen=st.snap.units.filter(u=>ids.includes(u.id)&&u.owner===st.snap!.playerCountry);
        if(chosen.length&&chosen.length<=256&&chosen.every(u=>!u.encircled&&!u.inBattle)){
          e.preventDefault();engineClient.command('haltUnits',{units:chosen.map(u=>u.id)});
          if(st.speed===0)engineClient.applyTacticalOrders();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        const cur = MODES.indexOf(st.mapMode);
        appStore.set({ mapMode: MODES[(cur + 1) % MODES.length] });
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        appStore.set({ panel: 'saveLoad' });
      } else if (e.key === 'Escape') {
        appStore.set({ panel: null, selection: { prov: null, unitId: null, country: null }, trace: null });
      } else if (e.key === 'f' || e.key === 'F') {
        // 検索はGameScreenのボタン経由（ここではトグル代替なし）
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
