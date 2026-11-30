# 大規模Tick性能検証

## Why
現行110州packで原子的Tickを有効化したが、統合G0目標の2000州・500師団・20戦線・5か国での性能は未確認。

## What Changes
- 公開packと分離した決定論的合成グリッドを生成する。
- 平時/戦時それぞれで通常/原子的Tickを35日実行、5日warmup・30日測定とする。
- 各日の状態hash・終了時のsave bytesを照合し、p50/p95/max、初期/終了規模、heap差分を出力。
- 大規模障害注入テストを追加。CIで測定するが時間値は合否条件にしない。

## Capabilities
### New Capabilities
- `large-world-tick-benchmark`: 大規模実エンジン性能・復元検証。

## Impact
tools/tests/CI/OpenSpecのみ。公開シナリオ、ゲームルール、保存形式の変更なし。