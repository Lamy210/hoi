# 統合ランタイム・既存仕様との整合契約

## 適用範囲と優先順位
現行ゲーム（legacy）と統合世代（integrated）は移行期間のみ区別する。新要件は統合世代の受入条件。現行の基幹specを無条件で上書きしない。切替PRごとに対応する既存Requirementを正確な見出し名でMODIFIED/REMOVEDし、重複した既存changeを統合・アーカイブするのは全受入後とする。参照strategyは純関数の供給元であり第二の本番エンジンではない。

| 既存baseline | 統合契約 | 切替時に解決する差分 |
|---|---|---|
| game-core | runtime_integration | コマンド経由の状態変更: 外部/AIコマンドと内部deltaを区別。無効コマンドのjournal/拒否watermarkのみ監査例外 |
| save-system | runtime_integration | バージョン検証と移行: 旧世代の自動移行を統合世代では明示拒否に変更、現行モードは維持 |
| simulation-clock | runtime_integration | 1日表示と内部6h戦闘の区別、暦日とオフセット |
| scenario-system | runtime_integration/economy_pop | pack schema、整数POP/建物/市場初期化、固定hash |
| data-pipeline | runtime_integration | 元データ、出典、変換、欠損の明示、シナリオfixture生成 |
| mod-system | runtime_integration | 依存順・未知ID・循環・上書き競合・pack fingerprint |
| country-system | politics | 不変ID、滅亡時の残存債務・資産・捕虜の処理 |
| politics-system | politics | 法律制定手順の承認/予約、支持率と安定度の区別 |
| event-system | politics/occupation | effectIdと発火ID、コマンド列の原子性 |
| population-system | economy_pop | 徴兵可能人口の一元計算: 月次だけでなく日次/命令直前。国籍と所在地集計を区別 |
| economy-system | economy_pop | 月次価格→前日フロー日次、整数会計、GDP付加価値 |
| resource-system | industry_production | 鉱床と在庫と採掘量の区別 |
| production-system | industry_production | WIP・型番lot・配賦・労働、旧二財はprojection |
| construction-system | industry_production | 実消費にIC/資材/労働の上限を追加 |
| research-system | designer_research | 研究進行の計算: 総RP有限、重み、年代、研究者0 |
| military-system | military_combat/occupation | 師団作成予約、移動合法性、戦線優先、占領進捗（既定14日と現行快速占領changeの整理） |
| combat-system | military_combat | 同時6h snapshotと原因別損耗、戦闘幅 |
| logistics-system | military_combat | 容量付き物量・港/輸送船、旧効率値はprojection |
| ai-system | military_combat/runtime_integration | 作業予算、権限、決定論、難易度の非対称資源生成を段階廃止 |
| diplomacy-system | military_combat/occupation | 条約・禁輸・通過権・講和の資産移管 |
| province-system | occupation | 所有・支配・操業・徴収の分離 |
| world-map | national_management_ui | 地図モード、進捗表示と支配確定の区別 |
| game-ui | national_management_ui | 操作プレビュー、snapshot付きtrace、段階的開示 |

## 実装切替の境界
1. G0: core ownership registry、検証済みdelta、immutable view、save pack識別、fault-injection。先にlegacyモードのhash再現を検証。
2. G1: POP・兵員予約・労働を一緒に切替。兵員の旧manpowerPool・Unit.manpowerをprojectionにし、訓練/補充/損耗の書込を台帳経由へ。出生死亡・初期人口の残差を整数で配分。
3. G2: 会計・市場・輸送・資源を切替。旧householdPool・treasury・価格・二財在庫のwriter停止。既存型番/配備の内訳を捨てない。
4. G3: 政治・建物・産業・研究・設計。実費と労働・容量の同じ予約口を使用。旧法律・研究・工場のmodifierを一度だけ適用。
5. G4: 軍事・補給・航空・海軍・占領。現行作戦/地図UXを保ち、損耗・捕獲・解放をG1/G2へ記帳。
6. G5: 全UI、性能、長期回帰、baseline差分適用、旧参照Tick削除。各ゲートは別PRに分割可能。G1〜G4で依存先が未切替なら型付きadapterのみ使用し、そのadapterの撤去条件をPRに記録。

## 日次順序・更新可視性
| フェーズ | 読む | 確定候補 |
|---|---|---|
| 0 command | 前日確定状態、issuer/seq/revision | 操作予約、政策提案、命令 |
| 1 politics/budget | 前日支持・所得・戦況・輸送能力 | 発効政策、予算枠、債務期限、軍民共通輸送の保護枠 |
| 2 population/market | 政策、前日価格/所得、人口 | 労働/動員予約、注文・出荷・着荷 |
| 3 industry/research | 予約済み人力・資材・金銭 | 実消費・仕掛・完成・研究 |
| 4 logistics/operations | 前日利用可能設備・在庫、共通輸送予約の残量 | 経路・燃料・供給・作戦案・未使用保護枠の民間待ち注文への再配分 |
| 5 combat | 6h開始snapshot、排他予約 | 4回の損耗delta、撤退、占領候補 |
| 6 occupation/events | 戦闘結果と権利 | 支配変更・事件・翌日損害 |
| 7 audit/commit | 全候補delta | 保存則、tick/hash、UI snapshot |

完成物・新工場・研究効果・空襲損害は翌日有効。ただしフェーズ2の着荷はその日の産業で予約可。政策はフェーズ1発効以降に有効（暫定§16の順序と区別）。月次は暦月末、週次は固定7日周期とし同一cadenceでも依存順を守る。Tick内部の数値でUIを更新しない。コマンド失敗は当該コマンドのみ拒否、監査失敗は全Tick rollback。拒否journalとwatermarkは成功したTickの監査記録としてのみ確定。外部へ失敗理由を返すがゲーム状態は変えない。

## 検証と運用
- 日次監査: 資金総額・物量のsource/sink・POP・予約・参照・有限性。整数上限超過は確定前に拒否。
- 決定論: 同seed・同コマンド、並べ替え、保存再開、低速/高速、無効命令、取消再送。
- CI: strict OpenSpec、型検査、単体、統合、build、地図/パネルE2E。1年戦争/平和/禁輸の固定seed、5/10年は別長期CI。パフォーマンスp95目標50msは計測前の仮説、2000州/500師団/20前線/5国、環境・ウォームアップ・サンプル数を記録。SLO未達で正しさを犠牲にしない。
- 監査ログはtick, phase, entityId, reason, delta, correlationIdを持つ。UI traceは保存対象から除外し確定snapshotから再計算。長期journalは上限付き、再送防止watermarkはevictしない。
- 自動セーブは確定状態のみ、直近正常世代を残す。破損ロード・pack不一致は元状態維持。外部サービス不要、ブラウザWorkerで完結。

## 決定事項と未確定のパラメータ
- 固定する契約: 一正本、整数予約/会計、外部命令検証、損耗原因、型番不変、同時戦闘、所有/支配/操業分離、失敗時rollback。バランス調整で緩和しない。
- 仮説として調整する値: 動員率（成人分母への換算）、賃金/税率/生活水準重み、建物IC・レシピ、研究係数、航空/海軍能力、占領時間、危機発火閾値。packのrulesetVersionに固定しセーブに対応付ける。実データ不足時は合成fixtureで検証し史実値と表示しない。
- ゲート間の矛盾: 既存軍事コマンドはG1で人員adapter、G2で装備・財務adapter、G4で統合作戦へ切替。G1/G2の段階でも損失/予約/返却は唯一の台帳writerへ送る。G4まで保存則を保てない経路が残るなら当該ゲートをリリース不可とする。
- 詳細契約と旧暫定仕様で数値や処理時刻が異なる場合は現行モードではdesign §15/16、統合世代ではspecsとcontractsを適用。切替後は対応する暫定仕様を整理する。

数値の単一適用・丸め・効果発効日・交差影響の検証は `balance-and-feedback.md` を参照。前日確定値の読み取りと当日資源予約の競合解消を区別する。フェーズ4の残余配賦は価格を再計算しない。

G2では実取引の方向別依存・賠償の会計、G3では設備維持/国家AI予算、G4ではWar/Peace/陣営・条約・権限の切替を行う。旧diplomacy-systemのCBなし宣戦はプレイヤーの明示確認と既定ペナルティを保持し、AIはpackの許可規則に従う。AIの統合世代への切替時はbaselineの難易度・壁時計予算・250国家分散（1日平均約36国であり数国ではない）の矛盾を修正する。既存和平仕様の返還・割譲・併合も同時に置換する。
