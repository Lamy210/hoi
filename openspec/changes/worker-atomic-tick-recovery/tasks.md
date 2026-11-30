# Tasks
- [x] 1.1 【目的】日単位確定。【対象】worker/core/tickBatch。【作業】atomicTicks有効化・進行結果。【テスト】最初/途中失敗、再開、無効入力。【期待】実際の確定状態と命令数。【完了】実装とテスト追加。
- [x] 1.2 【目的】UI同期。【対象】engineClient/pacer。【作業】単一step、障害snapshot、fatal停止。【期待】重複進行なし、停止。【完了】実装とWorkerクライアント境界テスト追加。
- [ ] 1.3 【目的】統合検証。【対象】CI。【作業】全テスト、E2E、strict。【期待】成功。
- [ ] 1.4 【目的】障害UIの追加検証。【対象】Worker RPC/Playwright。【作業】実ブラウザ障害注入、タイムアウト復旧。【期待】停止・再開を確認。