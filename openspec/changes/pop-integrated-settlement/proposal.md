# Why
#105のPOP移行の候補決済・保存形式・職業・UIをまとめて先行する。

# What Changes
- 開始stockを共有する月次人口・軍務決済、JSONチェックポイント、職業配分と人口投影。
- 実ゲームの人口タブを追加し、現行集約値と未接続指標を区別する。

# Impact
- Affected specs: pop-integrated-settlement
- Affected code: popSettlement.ts, panels.tsx, unit tests
