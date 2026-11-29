# Tasks
- [x] 1.1 【目的】グローバル定義除去。【対象】state/build/serialize/engine/research/equipmentCatalog。【作業】world固有カタログの複製と参照。【テスト】異なるpack、空pack、load。【期待】他worldに影響なし。【完了】実装と回帰テスト追加（CIはPRで確認）。
- [x] 1.2 【目的】全経路の参照統一。【対象】commands/UI/production/warehouse/issuedEquipment/equipmentCombat/modelExchange/AI。【作業】world引数を伝播。【テスト】係数・在庫・コマンド・UIの分離。【期待】同じIDでも自worldの定義。【完了】変更と回帰テスト追加（CIはPRで確認）。
- [ ] 1.3 【目的】統合検証。【対象】Check CI。【作業】typecheck・全テスト・build・strict。【期待】成功。【完了】CI成功とレビュー確認。