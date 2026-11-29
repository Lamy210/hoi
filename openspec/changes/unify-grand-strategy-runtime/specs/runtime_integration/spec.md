## ADDED Requirements

### Requirement: 段階的な正本切替と移行契約
各ドメインはlegacyまたはintegratedの所有者を一つだけ持ち、切替時に旧writerを無効化してprojectionを再構築しなければならない（SHALL）。同じゲーム内で二重更新することは禁止する。

#### Scenario: 段階的な正本切替と移行契約の検証
- **WHEN** 人口ドメインをintegratedへ切替する
- **THEN** 旧人口・manpowerの更新処理は停止し新台帳から旧UI互換値を生成する


### Requirement: 日次フェーズと原子的確定
日次処理は命令検証、政治/予算、人口/市場、産業/研究、補給/作戦、戦闘、占領/イベント、監査の依存順で実行し、確定前状態を外部へ公開してはならない（MUST NOT）。検証失敗時は未確定変更と乱数消費を破棄する。

#### Scenario: 日次フェーズと原子的確定の検証
- **WHEN** 戦闘後の監査で負在庫を検出する
- **THEN** tick・資金・在庫・乱数・命令watermarkは前回確定状態に戻りエラーを報告する


### Requirement: コマンド・計算根拠・バージョン
外部命令とAI命令は既存issuer/seq検証に加え対象revision、操作主体、条件を検証し、内部システムは検証済みdelta経由で更新しなければならない（SHALL）。予測・traceはsnapshotTick付きで読み取り専用とする。

#### Scenario: コマンド・計算根拠・バージョンの検証
- **WHEN** 古い作戦revisionのUIプレビューから命令が送られる
- **THEN** staleRevisionで却下し現在のrevisionを返す


### Requirement: セーブとシナリオの世代管理
統合世代のセーブはschemaVersion・packHash・rulesetVersion・tick・台帳・乱数・watermarkを保持し、参照・範囲・保存則をロード前に検証しなければならない（SHALL）。旧世代は切替完了後に明示拒否する。

#### Scenario: セーブとシナリオの世代管理の検証
- **WHEN** 統合世代で非対応旧セーブをロードする
- **THEN** 現ゲームを変更せず非対応世代として拒否し新規ゲームを案内する


### Requirement: 決定論的負荷予算
AI・経路探索・UI診断は実行時間でシミュレーション結果を分岐してはならない（MUST NOT）。安定ID・作業数・再開cursorを用い、性能は別途実測する。

#### Scenario: 決定論的負荷予算の検証
- **WHEN** 同じコマンドを高速環境と低速環境で実行する
- **THEN** 確定tickのhashは一致し診断のみ実測時間が異なる


### Requirement: システム横断効果の確定時刻
各効果はsourceId、対象、効果日、適用回数を識別し、同一の原因を同じ出力に二重適用してはならない（MUST NOT）。感度検証と長期回帰で保存則を満たさなければならない（SHALL）。

#### Scenario: システム横断効果の確定時刻の検証
- **WHEN** 生産確定後に設備が爆撃される
- **THEN** 当日出力を変更せず翌日の物理ICに損害を一度反映する
