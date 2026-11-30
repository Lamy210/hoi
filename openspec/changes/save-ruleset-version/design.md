# Design
- schemaVersionは直列化構造、scenarioFingerprintはシナリオ意味内容、rulesetVersionは実ゲーム実行規則。3つを独立させる。初期識別子はorbis-live-1。
- v23は一致するrulesetVersion必須。v4〜22は従来の開発期移行として現在ルールへロードできるが、過去のルール同一性は不明。旧ヘッダに明示識別子がある場合も不一致を拒否する。今後の統合cutoverで旧版拒否を別途決定する。
- build/loadでworld.runtimeへ固定。step/serializeで実装識別子と不一致なら実行前に拒否。load失敗時は既存worldを変更しない。
- CRCはheaderも含むが認証ではない。state hashと旧アンカーの意味を変えないためhashWorldには混ぜず、再現性比較はscenarioFingerprint/rulesetVersion/hashWorldの組で扱う。
- 案A: 明示version（採用、変更時の更新規律が必要）。案B: git SHA（無関係変更で拒否する）。案C: 自動コードhash（ビルド環境差/依存/対象範囲が未定義）。複数ルールの同時実行は今は実装しない。
- 決定論結果を変える計算式・順序・RNG・命令意味・バランスの変更で識別子を必ず更新。性能のみの同値refactorでは更新しない。PR #105の実ゲーム経済/研究/徴兵切替は該当し、マージ前に更新が必要。
- 自動検出ではなく明示宣言。パラメータregistry・旧ルール再現・全domain所有権は後続。