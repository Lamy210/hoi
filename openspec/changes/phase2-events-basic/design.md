# Design: phase2-events-basic

## Decisions

- **D-033 イベント実行**: 日次システム `events`（日次、AIの週次判断より先）。トリガー照合は「イベント定義順・国/州はインデックス順」で決定論。effects適用はコマンドを介さず直接適用（世界側の事象でありプレイヤー/AIの意思決定でない）が、ジャーナルに `{issuer:'event', seq, type:'fireEvent'}` を記録。
- **D-034 発火履歴**: `w.firedEvents: string[]`（セーブ対象・hash対象）。
- **パック検証**: events.json は任意ファイル（無くても可）。存在すれば参照整合（国ID・州ID・効果パラメータ範囲）を検証し、違反はPackValidationError。

## Non-Goals

- 条件式DSL・MODスクリプトAPI（Phase 5）・LLM文章生成（ビルド時のみ、検討）。

## ワールド分離・開戦イベントの照合境界
システム関数のみプロセスで共有し、イベント定義はbuild/load時に当該packから複製してruntimeへ保持する。セーブ形式と既存seenWars/firedEventsの保存方式は維持。warStartは日次フェーズ開始時の未照合かつ未終結の戦争集合を全定義で共有し、照合後にseenWarsを更新する。非一致定義が後続の一致定義を阻害しない。同一イベントは同tick最大1回（複数戦争が同時成立しても1回）。once:falseでも同じ戦争で翌日再発火しない。研究・装備カタログ分離およびイベント効果の原子的移行は別課題。
