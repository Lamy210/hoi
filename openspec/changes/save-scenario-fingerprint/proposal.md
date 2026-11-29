# セーブとシナリオ同一性の強化

## Why
旧指紋は技術・装備・イベント・国家・経路等の変更を検出できない。別シナリオを誤って復元すると決定論が崩れる。

## What Changes
- v22セーブに正規化したシナリオ内容の64bit指紋を追加し、復元時に検証する。
- world構築時に入力packを固定し、異なるpackでの保存を拒否する。
- v4〜v21の既存検証経路は維持し、新指紋のない旧データには同等の保証をしない。

## Capabilities
### New Capabilities
- `save-scenario-identity`: 新規セーブのシナリオ同一性検証。

## Impact
G0先行修正。loader/build/state/engine/save/CI。新規セーブはv22。外部依存・Tick計算式変更なし。