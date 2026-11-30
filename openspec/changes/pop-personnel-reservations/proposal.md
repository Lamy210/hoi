# 地域POPの軍務予約と損耗遷移
## Why
統合Phase G1/G4では軍務人数をPOPから排他的に引き当て、訓練・師団・療養・捕虜へ関連付ける必要がある。現行連続人力の切替前に予約保存則を検証する。
## What Changes
- 一意の予約slice ID、人口cohortキー、軍務assignment、整数人数を関連付ける。
- 開始stockに対する予約・移管・復員・確定死亡を原子的な一括処理として提供する。
- 予約重複、孤立、過剰引出し、同batch再使用、人数不一致を拒否する。
## Capabilities
### New Capabilities
- `pop-personnel-reservations`: 整数POP軍務予約と状態遷移。
## Impact
純粋core、単体テスト、OpenSpec、CI。実ゲームWorldState、保存形式、rulesetは不変。