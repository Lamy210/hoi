# 実ゲームRulesetVersion

## Why
シナリオ指紋とセーブschemaは実行時の計算式・順序の変更を識別しない。統合G0で実ゲームのルールセット識別を導入する。

## What Changes
- liveルール識別子を一元管理し、world構築・復元時に固定する。
- v23ヘッダにrulesetVersionを必須化。対応外・欠落を拒否。
- v4〜22の既存開発期移行を維持するが、旧版の計算規則を復元できるとは扱わない。
- ルール変更時のversion更新契約とテストを追加。

## Capabilities
### New Capabilities
- `save-ruleset-version`: 実ゲームルールの互換性識別。

## Impact
engine/core, save, scenario, tests, OpenSpec, CI。計算式とstate hashは変更しない。