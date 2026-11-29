# 設計
- イベント分離(#107)と同じruntime所有モデル。packは既存検証済み入力、runtimeカタログはstructuredCloneで別world/入力の変更から分離。
- techDefs(w)/equipmentModels(w)を唯一の読み取り入口とし、別の正本は持たない。戻り値はreadonly配列。定義そのものを変更するゲームコマンドは追加しない。
- build/loadの両方で同じpack由来データを用意し、保存時のpack fingerprint方式と既存schemaは維持。改造packのfingerprint検証強化は別課題。
- AIの未使用グローバル技術順キャッシュは削除。研究・生産式の変更、Tick rollbackは対象外。