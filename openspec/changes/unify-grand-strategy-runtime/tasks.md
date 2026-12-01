# Tasks
- [x] 1.1 現行mainの二重エンジンと既存OpenSpecを照合し、CR-01〜30をproposal/designへ記載。
- [x] 1.2 strategy/model.ts と rules.ts の入力検証・決済丸めを修正、strategy-runtime-invariants.test.ts に回帰を追加（前回CI成功）。
- [x] 1.3 前回HEAD 3b028d4 のCheck（46169958463）で strict OpenSpec・typecheck・npm test・build・bench・test:pages 成功、Specification Design（46169958388）成功。今回HEADの新仕様検証は別途確認する。
- [ ] 2.1 core/state.ts・scenario/build.ts に排他正本/IDの契約を定義、初期化・二重計上テスト。
- [ ] 2.2 core/scheduler.ts をフェーズ化、日次/週次/月次と同時戦闘の順序テスト。
- [ ] 2.3 save/serialize.ts・worker.ts 新形式の原子保存/旧形式拒否/再開hash一致テスト。
- [x] 3.0a core/market.ts・systems/economy.ts: 共通価格・支払上限・実数量決済・装備輸入注文・集約走査を接続し単体/実ゲーム統合テストを追加（前回CI成功）。
- [x] 3.0b CI: check/spec-design に新Changeのstrict validationを追加（実行未確認）。
- [ ] 3.1 economy の採掘/在庫/日次需給/整数通貨台帳、資源・資金保存テスト。
- [ ] 3.2 貿易・海上輸送・禁輸・escrow、重複予約と輸送ロス回帰。
- [ ] 3.3 財政・税・賃金・国債・債務再編、債権債務一致テスト。
- [x] 3.4a systems/population.ts・production.ts: 自然補充の単一化、配備/訓練予約・占領による未配備上限、労働力診断を追加。live-manpower-budget.test.ts で境界検証（前回CI成功）。
- [ ] 3.4b 命令実行直前の徴兵上限、復員・戦死/負傷、整数の地域POP台帳を実装し旧集計をprojection化。
- [ ] 3.4 population の地域POP・動員/復員/教育、回復と人口保存テスト。
- [ ] 4.1 politics の政体/政党/議席/連立・選挙、議席保存と支持率テスト。
- [ ] 4.2 閣僚・利益集団・政治危機・国号/旗、ID保持・危機再発防止テスト。
- [ ] 4.3 focus/spirits のDAG・排他・modifier、冪等性テスト。
- [ ] 5.1 construction の民需容量・修理・資材予約、二重支出回帰。
- [ ] 5.2 production の工場・WIP・効率・資源台帳、型番切替保存則。
- [x] 5.3a systems/research.ts: 日次RPの均等配分を実装。live-research-budget.test.ts で1枠と2枠の総量を比較（前回CI成功）。
- [ ] 5.3 strategy/designer と research の本番接続、装備凍結/研究RP/MIOテスト。
- [ ] 6.1 logistics の地域索引・燃料・容量配賦、容量超過/dirtyテスト。
- [ ] 6.2 fronts/garrisons のコマンド橋渡し、手動優先・上限・経路失効テスト。
- [ ] 6.3 combat の同時解決・幅・装甲・損耗、順序独立テスト。
- [ ] 6.4 air の任務・防空・爆撃、出撃/燃料/損害保存テスト。
- [ ] 6.5 occupation の操業権・駐屯人員・抵抗、重複徴収禁止テスト。
- [ ] 7.1 UI政治/市場/POP画面と命令・不足診断、Playwright操作確認。
- [ ] 7.2 UI工業/兵器/研究画面、設計→生産→実配備E2E。
- [ ] 7.3 UI補給/航空/占領/国策画面、命令→戦闘→占領E2E。
- [ ] 8.1 1/5/10年の平和・戦争・禁輸・総動員・空襲・破産シナリオ回帰。
- [ ] 8.2 実シナリオ性能計測、p95/CPU/メモリ/命令予算を報告。
- [ ] 8.3 既存OpenSpec差分の重複整理・旧正本廃止・リリース判定。未完了のままアーカイブしない。


## 9. 詳細契約から実装へ（未完了）
- [x] 9.0 8能力の受入要件・既存23仕様の対応表・ドメイン契約を詳細化（strict CIは今回HEADで確認する）。
- [ ] 9.1 core/state・scheduler・command・save・worker: ドメイン所有権とatomic commit、故障注入でhash/乱数/seq不変、旧形式拒否のテスト。
- [ ] 9.2 scenario・population: province/citizenship/age/occupation/status初期化、予約・死亡・負傷・移住・教育の整数保存テスト。3.4bと同一作業の詳細。
- [ ] 9.3 economy・market・logistics: 会計・債務・注文・escrow・輸送状態機械、現金/物量保存と禁輸テスト。3.1〜3.3の詳細。
- [ ] 9.4 politics・events・country: 議席配分、連立、法案、効果台帳、政変と領域移管、再送/ロードの冪等性。4.1〜4.3の詳細。
- [ ] 9.5 production・construction・resource: 建物帰属と稼働、IC配賦、WIP、採掘・転換、資産占領の保存テスト。5.1〜5.2の詳細。
- [ ] 9.6 research・designer・equipment: 凍結型番、設計検証、MIO支援枠、研究割当と実配備E2E。5.3の詳細。
- [ ] 9.7 military・combat・logistics・ai: 作戦revision/権限、同時戦闘、補給予約、海空任務と爆撃のテスト。6.1〜6.4の詳細。
- [ ] 9.8 occupation・diplomacy: 占領候補、権利移管、駐屯・抵抗、講和・解放、二重徴収拒否。6.5の詳細。
- [ ] 9.9 ui: 各パネル・地図モード、trace snapshot、コマンド失敗/回復をPlaywright検証。7.1〜7.3の詳細。
- [ ] 9.10 各切替時に関連baselineのMODIFIED/REMOVED差分を同じ実装PRで作成しstrict検証。契約対応表とテストIDを突合し未実装/既存動作の混同をなくす。8.3の詳細。

## 10. 数値校正・システム間の整合
- [x] 10.0 CR-37〜48をレビューし設計・ドメイン契約・受入仕様へ反映。180日合成ショックと占領政策の計算例を記録（ゲーム実測ではない）。
- [ ] 10.1 BAL-01〜03: population/market/productionで成人率換算、単調性、価格量子と丸め残差、資材制約を検証。各テストで入力・期待値・実結果を記録。
- [ ] 10.2 BAL-04/05: 統合モデルで180日・1/5/10年を固定seedで実行、GDP・財政・備蓄・生活・危機の時系列を比較。回復不能ループと支配戦略の原因を分析。
- [ ] 10.3 BAL-06〜09: 研究/生産/占領/輸送/債務の予算・物量・権利・現金の保存検証。占領政策を行政費と駐屯機会費込みで比較。
- [ ] 10.4 BAL-10: UI/traceに原因・直接効果・下流効果・効果日を表示。rulesetVersionとpack hashを保存し、初期係数校正と承認を実施。

## 11. 戦略バランスの検証
- [x] 11.0 CR-49（参照モデルの架空研究RP最低値）を削除し0/1/2/10研究者の回帰を追加（前回CI成功: 46262109709）。
- [x] 11.1 tools/strategyBalance.ts・balance.ts に既存参照Tickの5ケース、各2回の再現性/保存則/方向性チェック、時系列JSON、Check CI呼出を追加（前回CIの180日実行成功: 46262109709）。
- [x] 11.2 `contracts/strategic-balance.md` に複数戦略の数値例とBAL-11〜15、校正手順を定義。
- [ ] 11.3 統合WorldStateで同条件の長期・多seed・対称/非対称国家AI対戦、陸海空軍・政治・財政の戦略比較を実施し、支配戦略・回復性・戦争持続期間を評価する。

## 12. 外交・戦争終結・国家発展・AI
- [x] 12.0 既存外交/講和/AIコードとphase4仕様をレビューしCR-55〜63・詳細契約を追加（今回strict CI未確認）。
- [ ] 12.1 DPL-01〜04 方向別外交、実取引依存、条約・参戦・停戦を既存diplomacyへ接続し矛盾テスト。
- [ ] 12.2 WAR-01〜05 価値固定・貢献度・疲弊・降伏・継続能力を戦争/POP/財政/補給へ接続し粒度不変と360日境界を回帰。
- [ ] 12.3 PCE-01〜05 型付き条項、返還/割譲、revision、国家消滅、賠償の原子適用を検証。旧demandの符号・適用方向を修正してから切替。
- [ ] 12.4 DEV-01〜04 設備維持/成長/復興・研究/雇用・賠償の保存と中長期シナリオを実行。
- [ ] 12.5 AI-01〜05 国家AI/委任権限、予算、未知情報、役割入替、冷却を検証し旧資源ボーナスを統合世代で停止。
- [ ] 12.6 UI戦況/講和/成長/予算プレビューと受入E2Eを追加。BAL-16〜20を固定seedで評価。

## 13. POP切替の先行実装（mainとの対応）
- [x] 13.1 #117: 整数州人口・所有人口の集計と保存検証（PR CI成功、main fa1f0ed）。
- [x] 13.2 #119: 7次元の純粋人口遷移・開始stock制約・保存則（PR CI成功、main baf70fe）。
- [x] 13.3 #120: 明示seed・独立人口投影・成人動員率校正（PR CI成功、main a8dea1f）。
- [ ] 13.4 切替: pack人口構成と既存配備/訓練/未配備の予約移管、国籍/居住/権限参照、残差と永続イベント、save/hash、旧集計のprojection化、UI/E2E。13.1〜13.3のみで完了扱いしない。

- [x] 13.5 #121: 現行集約人力の募集/訓練/再編/補充直前の上限再検証（PR CI成功、main f70502b）。13.4の軍務予約台帳の代替ではない。

- [x] 13.6 #122: 軍務予約sliceの人数照合・部分移管・復員・確定死亡の純粋計算（PR CI成功、main 9bf292b）。実ゲームの小数兵員を暗黙に死亡扱いしない。13.4には永続予約、人口イベントとの同時更新、初期移管の明示方針が必要。

- [x] 13.7 #123: 実WorldStateからの整数POP移行プレビュー・国別最大剰余・軍務予約引当（PR CI成功、main 6a6ae93）。実切替や歴史的国籍復元ではない。

- [x] 13.8 #124: 人口ゼロseed参照検証と0人師団診断（PR CI成功、main 0e7be41）。0人師団の実処置は未決定。
- [x] 13.9 #125: 人口flow別固定小数点残差計算（PR CI成功、main 8a3169b）。実WorldStateへの接続は未完了。

- [ ] 13.10 #126: 候補月次人口・軍務の共通開始stock決済、JSONチェックポイント、職業配分・人口投影、現行集約人口タブ（PR作成、CI未確認）。実pack・WorldState/save/hash/Worker・政治/税/産業接続は未完了。13.4/3.4/7.1の完了とはしない。
