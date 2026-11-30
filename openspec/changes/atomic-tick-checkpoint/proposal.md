# 原子的Tickのチェックポイント検証

## Why
既存stepTickはコマンド・tick・複数cadenceを直接更新する。後段の例外で前段だけ確定し、再試行でsequenceや資金等の不整合を起こす。G0の原子性を実ゲームで段階検証する。

## What Changes
- オプトインatomicTicksモードでTick前のWorldStateをチェックポイント化し、伝播した例外で全状態を復元する。
- runtime・未適用命令・乱数キャッシュも復元。成功時の順序と既存参照は維持。
- 故障注入テストと比較計測を追加する。通常Workerはまだ既存モード。

## Capabilities
### New Capabilities
- `atomic-tick-checkpoint`: 実ゲームTickの障害復元PoC。

## Impact
engine/core, tests, bench, OpenSpec。セーブ形式・ゲーム計算式は不変。