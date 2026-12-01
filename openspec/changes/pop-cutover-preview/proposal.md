# POP切替の読み取り専用移行プレビュー
## Why
G1の完全POP切替では既存の小数兵員・未配備人力・訓練予約を人口stockから移管する必要がある。暗黙丸めや人口消失を防ぎ、実WorldStateで移行可否を検証する。
## What Changes
- 国別の既存連続兵員を最大剰余法で整数化し、各割当差分を明示する。
- 明示的な人口seedから軍務予約へ振替し、人口保存と予約一致を検査する。
- WorldStateの読み取り専用adapterを追加し、待機注文を除外する。
## Capabilities
### New Capabilities
- `pop-cutover-preview`: POPの移行計画と整合検証。
## Impact
core/system adapter・テスト・CI。実行中の正本・save・rulesetは不変。