# World-local research and equipment catalogs

## Why
createEngineのグローバル技術・装備定義が後から生成されたpackで上書きされ、既存worldの研究・生産・戦闘・倉庫・UIの意味が変化する。G0のシナリオ分離前提を満たさない。

## What Changes
- build/loadでpackの技術・装備定義をworld runtimeへ複製する。
- 全利用箇所をworld明示参照に変更しグローバルsetterと未使用AIキャッシュを削除する。
- セーブ形式・数式・通常の単一pack動作は維持する。

## Capabilities
### New Capabilities
- `world-local-catalogs`: シナリオごとのカタログ隔離と復元。

## Impact
Phase G0先行修正。engine, research, equipment, production, warehouse, UI, tests。外部依存・保存形式の変更なし。