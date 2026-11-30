## ADDED Requirements

### Requirement: Tick障害時の状態復元
atomicTicksを有効化したengineはコマンド適用から日次・週次・月次処理までの単一Tickをチェックポイントで保護し（SHALL）、伝播した例外に対してWorldStateとruntimeを復元し元の例外を通知しなければならない（SHALL）。

#### Scenario: 後段のシステム障害
- **WHEN** コマンドと先行システム適用後にシステムが例外を送出する
- **THEN** tick、資金、装備、命令、sequence、通知、乱数、派生キャッシュをTick開始時へ復元し、自動再試行しない

#### Scenario: 障害の解消後に再実行
- **WHEN** 失敗原因を除去して同じTickを実行する
- **THEN** 同一seedの正常実行と状態ハッシュおよび保存内容が一致する

### Requirement: 正常時の計算互換
atomicTicksは正常時の既存システム順・計算式・セーブ形式を変更してはならない（SHALL NOT）。

#### Scenario: 同一seedの比較
- **WHEN** 通常モードとatomicTicksで同じコマンド列を進める
- **THEN** 各Tickの状態ハッシュとセーブバイトが一致する

#### Scenario: 未検証の本番切替防止
- **WHEN** atomicTicksを指定しない
- **THEN** 現行のTick経路を使用する
