## ADDED Requirements

### Requirement: 日単位の確定と障害同期
Workerは原子的Tickで進行し（SHALL）、途中障害があれば最後に確定した日のsnapshotと消化命令数を返さなければならない（SHALL）。失敗日は自動再試行してはならない（SHALL NOT）。

#### Scenario: 最初の日の失敗
- **WHEN** 未適用命令があり最初の日が失敗する
- **THEN** 命令とsequenceは復元され、確定日数と消化命令数は0になる

#### Scenario: 複数日途中の失敗
- **WHEN** 5日要求の3日目が失敗する
- **THEN** 2日目の状態と実際の消化命令数を返し、明示的な再進行は3日目から行う

### Requirement: UI進行待機の解放
UIは同時stepを送信せず（SHALL NOT）、step完了応答により待機を解放し、障害時は一時停止しなければならない（SHALL）。

#### Scenario: 進行中の独立snapshot
- **WHEN** step待機中に独立snapshotが到着する
- **THEN** step待機を解放せず、step完了応答を待つ

#### Scenario: 確定snapshotを生成できない
- **WHEN** Workerがstep後のsnapshotを生成できない
- **THEN** UIはセッションを停止してエラーを表示し、自動的に進行しない
