# 国家研究力の有限配分

## Why
現行実ゲームでは国家RPが各研究枠へ全量加算され、並行研究で総量が倍増する。統合PR #105の独立可能な修正を先行する。

## What Changes
- 国家日次RPを既知の稼働研究に均等配分し、年代補正を配分後に適用。
- 完了余剰は同日に再配分せず、翌日から残存案件に全量配分。
- UIに現在の総予算・配分・進捗見込みを表示し、枠数と年代係数はエンジン正本から参照。
- 計算規則変更に伴いRulesetVersionをorbis-live-2へ更新。

## Capabilities
### New Capabilities
- `live-research-budget`: 実ゲームの日次有限研究予算。

## Impact
research、ui、RulesetVersion、tests、CI。研究者POP、重み、MIOは未実装。保存構造v23は維持。