# 設計
- manifest/provinces/countries/edges/relations/techs/events/equipmentModels/maritimeのJSON意味内容を対象とする。配列順序を保存し通常のオブジェクトキー順を正規化。初期外交関係はbuildWorldとhashWorldが挿入順を保持するためentriesの順序を指紋に含める。任意定義の欠落は空配列/海域なしに正規化。URL/検証方式/出典/表示用bbox/描画ファイルは対象外（描画資産は既存SHA-256経路）。
- FNV-1a 64（UTF-8、接頭辞fnv1a64-v1）を同期処理で算出。暗号学的認証や衝突不存在の保証ではない。非有限値を拒否。tick内では算出しない。
- v22はscenarioFingerprint必須、旧schemaFingerprintは既存形式の補助値として残す。v4〜v21は旧指紋で判定し、v22として再保存した時点から新指紋で検証する。旧セーブの異なる定義は遡及検知できない。
- createEngineは入力packを複製し、build/deserializeがworldに指紋を設定する。serializeWorldとEngine.loadFromは構築時の指紋から変更されたpackを拒否。既存のstate hash・CRC・参照整合検証は維持。
- pack内部の直接変更、正規化アルゴリズム変更、旧版互換廃止、RulesetVersion管理の扱いは今後の統合基盤で追加検討。