# ドメイン詳細契約（統合世代の実装目標）

## 共通データ規約
IDはシナリオ由来の文字列または単調増加する安全整数（配列indexを外部IDにしない）。参照先は型付きID。内部キャッシュはindexを使ってよい。人数・装備個数・通貨最小単位はsafe integer、その他の物量は財定義の最小量子で整数化する。割合は0..1、抵抗/順応は0..100（明示例外）。端数は最大剰余法、同率はID昇順。通貨scale=100、資源scale=1000を初期値としてpackで固定し、規定桁の超過やオーバーフローは拒否。コマンドはissuer/seq/expectedRevision、結果はok/reason/changedRevision/traceId。各コマンド名は新規候補で、実装時に既存同等コマンドを拡張し重複追加しない。UIは英日ラベル、単位と算出時点を返す。以下のバランス係数は初期仮説で、データ駆動とし実測後に調整する。

## POL — 政治・国家
| モデル | 必須属性 |
|---|---|
| Country | id, tag, displayProfileId, governmentId, alive |
| Government | headOfStateForm, selectionMode, authorityMode, rulingPartyIds, legitimacy, coercion, stability, electionDueTick, cabinetRevision |
| Ideology | id, axes (economic, civil, centralization, nationalism), policyAffinity |
| Party | id, countryId, ideologyId, eligible, support, seats |
| InterestGroup | id, sector, influence, satisfaction, membershipWeights |
| Cabinet | roleId, appointeeId, partyId, loyalty, competence, term |
| PolicyProposal | id, slot, target, proposer, requiredPP, approvalRule, state, enactTick |
| Crisis | id, type, pressure, consecutiveDays, cooldownUntil, state |
| Focus/Modifier | id, prerequisiteIds, exclusiveGroup, progress, appliedEffectIds, sourceId, targetId, op, expiryTick |

国家元首制度（共和制/君主制/その他）、選出方式（競争選挙/限定選挙/非選挙）、権限（議会/大統領/行政集権）は独立。思想は別の価値軸。政党、政府、国家元首を同一視しない。支持率は有権者の分布を基礎とし、所得・生活・治安・税・戦争疲弊・政策親和性を要因に加え、非負重みを正規化（全0なら均等、適格党0なら選挙不可）。議席は選挙・明示補欠のみ更新。政府支持率は連立政党の合計とは別の評価値。議会承認は賛成議席が議会総数の過半数（棄権は賛成に含めない）、政体別の特別多数はpackで定義。連立離脱は信任判定、独裁制も行政能力/忠誠/弾圧費を要求し無条件の政策実行を許可しない。

法律・閣僚・国家方針コマンド: proposePolicy(slot,target), votePolicy(id), withdrawPolicy(id), formCoalition(partyIds), appointCabinet(role,person), callElection(), startFocus(id), cancelFocus(id)。同一slot予約を一件に制限、発効時の失権で取消。PP予約は可用量から除外し、発効時だけ消費。取消は未消費予約返却、既発生の行政費は返却しない。modifierの加算/乗算/上限順は基礎→加算→乗算→clamp、同一source/effectは一度。政策前提消失時はpackのpause/cancel規則。危機はpressure 0.8以上30日、終了後180日冷却を初期値、イベントIDで一意化。内戦時は分離される地域・兵員・資産・債務を明示し、移管合計は元量以下。分離国家への残余割当はID順。現代の実在政党データはシナリオの別作業であり必須ではない。

UI: 国政ダッシュボード、選挙/議席、連立、閣僚、利益集団、法案の進行、危機要因、国策DAGと国家精神。失効・否決理由を表示。テストPOL-01 議席100保存、02 否決/PP予約、03 国号変更参照不変、04 政変再送/分離保存、05 modifier期限。

## POP — 人口・労働・動員
| モデル | 必須属性 |
|---|---|
| PopCohort | provinceId, citizenshipId, ageBand, occupation, status, residenceStatus, literacyBand, count |
| PersonnelReservation | id, countryId, holderType, holderId, cohortAllocations, state |
| EducationOrder | id, provinceId, targetOccupation, reservedCohorts, seatCount, cost, completionTick |
| LaborAllocation | buildingId, occupation, assignedCount, snapshotTick |
| PopulationEvent | id, tick, reason, fromKey, toKey, count |

年齢は0..14、15..64、65+。職業は農業、採掘、工業、建設、サービス、研究、行政、その他、未就業。兵員statusは民間、動員未配備、訓練、現役、駐屯、療養、捕虜、予備役とし、職業とは独立する。難民は所在地の移動と居住状態（resident/displaced）で表現し、居住状態もcohortKeyの構成要素とする。世界人口を増やさない。子供・高齢者は初期ルールで動員/一般労働不可。職業は能力/技能の区分、statusは現在の拘束状態であり、非民間の元職業を保持しても同日の労働に算入しない。

人口の帰属: 居住人口=所在地別、国民=国籍別、法的領土人口=owner別、支配人口=controller別。税・労働・徴兵にはそれぞれの適格ルールを用い混同しない。国籍と支配の一致する適格成人を動員候補とし、動員率は現行総人口率1/2/5%を基準成人比0.60で割った成人率（正確な有理数）を初期値にする。現成人比に応じて毎日再換算せず、packで校正する。既動員人員（available/training/deployed/garrison/recovering/captive）は新規徴兵上限から控除。予備役は民間就業可で、再動員時に排他予約。既に動員された兵員の配置/補充は新規動員ではないため、法律・占領で新規徴兵が止まっても利用権が残る場合に限り移管可。暫定実装のpool縮小と統合世代の返却イベントを区別する。撤回時は元のcohortに戻す。復員、戦死、負傷、捕虜解放は原因別に記録する。捕虜は保有側の徴兵/自由労働に算入しない。死亡時は関連予約数量も同時減算。戦闘の実数期待損耗は整数端数残差を保存し、実損失を確定する。

労働割当: 既に確定した軍務/教育予約をまず除外し、残る就業可能者を食料/基礎インフラ→ユーザー優先度付き職場（同優先度ID順）に割り当てる初期案。新規動員は保護対象の基礎労働者を除外し、許可された政策による解除のみ可能。民間職場のallocated<=eligible; 工場稼働率=min(1, assigned/needed)（needed=0なら1）。就業者を他職場で重複利用しない。教育は教育席・授業料・時間を要し、修了者のみ技能変換。月次出生・自然死・高齢化の丸め残差を保存。移住は隣接/合法経路と受入上限、治安・実質賃金・生活水準差で評価し、1月あたり適格人口の1%を初期上限。捕虜・現役等は自由移住しない。
コマンド: setMobilizationPolicy, reservePersonnel, cancelTraining, demobilizeUnit, setLaborPriority, startEducation, setMigrationPolicy。内部move/deathイベントは外部コマンドから直接発行不可。
UI: 州/国の人口ピラミッド、階級/職業、識字、失業、動員/損耗、移住、教育、不足診断。テストPOP-01 整数総和、02 同日二重予約、03 占領/法改定、04 死亡と療養、05 取消/配備/復員、06 労働排他、07 移住/教育。

### 移行境界（#117 / #119）
- #117の現行正本は整数州人口であり、国家人口は法的所有州合計。新しいPOP世代の国籍別人口とは異なる指標。割譲で所有州合計が変化しても国籍を自動変更しない。UI/APIでは所有人口・居住人口・国籍人口・支配人口を別名で投影する。
- #117の純自然増減の確率丸めは暫定規則。完全POP世代では出生・自然死・戦死を明示別イベントにし、月次残差を保持する。純増減から出生数と死亡数を逆算して歴史を捏造しない。
- #119の純粋な7次元cohort遷移では開始stockからの全引出しをまとめて検証する。同batchの出生・加齢・移住の着荷を再使用しない。永続event ID、軍務予約の同時更新、国籍/州IDの参照、移住政策と経路、残差の保存、UIはWorldState切替時に実装する。純粋モジュールを別の稼働人口正本にしない。
- 年齢初期化比率はpackで明示し最大剰余法で整数分割する。成人率0.60は動員率校正基準であって全packの実人口統計を意味しない。

## ECO — 財政・市場・貿易
Account(id, countryId, ownerType, balanceMinor), LedgerEntry(id, tick, debitAccountId, creditAccountId, amountMinor, sourceId), Debt(id, debtorAccountId, creditorAccountId, principalMinor, annualRateBps, dueTick, status), GoodDef(id, unit, quantum, basePriceMinor, category, recipeIds), MarketQuote(marketId, goodId, priceMinor, priorOffer, priorDemand), Order(id, buyer/seller, limitPrice, requested, reserved, priority, status), Shipment(id, orderId, routeId, quantity, escrow, departureTick, arrivalTick, lossQty, status)。
現金は国庫・国別家計・企業・金融債権者・escrow間の移転のみ。初期シナリオ総額を固定、通貨発行は別拡張。税額=floor(課税対象実現所得×税率)、給与=実就業賃金、政府支出は承認予算・国庫の小さい方。税率は0..0.5を暫定維持。徴税と購入を同じ台帳で区別し、生活水準は前日確定収入を参照。債務元本は貸し手現金を原資とし、債権者/債務者で同額。利息=元本×年率×経過日/年日数、整数残差保存。返済不足は元本期限超過と未払利息を別属性で管理し、自動的な元本組入れ・未払利息への複利は禁止。再編は双方の元本を書き換える明示イベント（現金生成なし）。債務上限/信用評価はpackの比率、初期国庫赤字は自動借入しない。

市場: regionalMarketはアクセス可能な地域集合。輸入輸出の注文価格が交差するペアのみ、価格→priority→ID順で照合。注文/在庫/現金/輸送のminで数量を決める。単価は両指値の中点を量子に丸めるが売手下限・買手上限内。価格×数量の最小通貨丸めは一回だけ、0円決済禁止。escrowは買手→予約口座、在庫はavailable→reserved→inTransit。到着時に実着荷量分を売手に決済、失われた分は買手へ返金（初期リスク負担ルール、保険は別拡張）。出荷前取消は在庫と全escrowを返却、輸送中は強制取消ではなく配送/転送/損失で終端。禁輸・開戦・経路喪失時は未出荷停止、輸送中は合法港へ退避または損失。関税は独立会計記帳、輸入数量を増やさない。価格平滑化はdesignの0.2、上下限0.25..4、無活動は維持。支払可能な買注文と実在庫内の売注文を価格入力とし、未充足実需要は別指標。quoteは最小通貨1/10000の内部量子と残差を保持し、実決済は最小通貨に一回丸める。関税を含む支払総額をescrowで予約し、部分着荷ごとの累積支払は予約総額を超えない。食料・消費財の需要は人口、産業中間財はレシピ、燃料/軍需は予約需要。充足率=実消費/要求、要求0はN/A。GDPは付加価値の期間合計、CPIは固定基準バスケット、月次実質成長は基準実質GDP比。生活水準の暫定重み: 食料0.4、消費財0.25、実質所得0.25、住宅/サービス0.1（各0..1）。packで無効な要素のみ除外して有効重みを正規化する。未観測要素がある場合は総合指標N/Aとし、既存モードと区別する。

コマンド: setTaxRate, setBudgetShare, issueDebt, repayDebt, restructureDebt, submitTradeOrder, cancelTradeOrder, setTariff, setEmbargo, setStockpileTarget。税率/配分/権限/残高を検証。UI: 予算、日次月次収支、債務期限、財別供給/需要/在庫/輸送、価格推移、取引不足理由、GDP/CPI/生活水準。テストECO-01 現金保存、02 元本と利息、03 二重注文/部分着荷、04 禁輸/輸送損失、05 価格ゼロ境界、06 GDP中間財除外。

## IND — 工業・建設・資源
Building(id, provinceId, typeId, ownerId, operatorId, level, damage, condition, state, laborDemand, baseIC), Deposit(id, provinceId, goodId, remaining, extractionRate, renewable), ConstructionProject(id, provinceId, type, priority, targetId, remainingIC, status), ProductionLine(id, countryId, buildingId, designRevisionId, allocatedIC, efficiency, progressWip, state), EquipmentLot(id, revisionId, quantity, holderType, holderId)。
建物: 民需、軍需、造船、鉱山、精製、発電、鉄道、道路、港、補給拠点、空港、研究施設。初期はシナリオが有効にした種類だけ稼働する。電力なしのpackでは電力制約は非適用（N/A）。物理IC=baseIC×level×(1-damage)×condition×laborFill×powerFill。conditionは設備維持契約に従い初期1、戦闘損傷とは別。ICは現金でなく当日作業量。工場種類別の能力と操業権を先に確定する。建設/修理/民生はcivilICから、軍需ラインはmilICから、造船はdockICから配賦。各用途間でICを自動転換しない。優先度→ID順で配賦し未使用ICは同フェーズで一回だけ再配分、翌日繰越なし。建設資材/現金を実作業分だけ消費、完成は翌日稼働。修理は損害を下限0まで回復。資源採掘は鉱床残量と能力で上限、輸送は別予約。renewable明示時のみ地中減算なし。変換レシピはinput/output係数をpackから取得し、実稼働分の仕掛だけ記帳。productiveIC=allocatedIC×efficiencyとし、材料・現金は実作業のmin制約として一度だけ適用。材料不足を物理ICと効率へ重複適用しない。

ライン効率は0.1..0.9を初期範囲、実稼働時のみeff+=0.01×(cap-eff)×稼働比。新設0.1。共通部品比は材料原価重みの共通量/新旧合計の大きい方、旧型変更でfloor+(old-floor)×commonRatio。仕掛は旧revision専用、切替時は旧ライン完了または回収率（pack指定）で解体し残りを損失。完成数=floor(WIP/ICperItem)、資材投入済みのWIPから控除。完成品は翌日利用。倉庫から訓練、配備、輸送、損失までlot単位で追跡し、既存modelStock等のaggregateはprojection化する。
コマンド: startConstruction, pauseConstruction, setConstructionPriority, allocateFactory, createProductionLine, switchLineRevision, pauseLine, cancelLine, setEquipmentPriority, setRepairPriority。UI: 建物/工場所在地、IC内訳、資材不足、キュー、生産効率、日次予測、型番在庫、損傷/復旧。テストIND-01 IC排他、02 資金/資材不足、03 採掘枯渇、04 WIP切替/解体、05 lot保存。

## RND — 兵器設計・研究・MIO
TechDef(id, category, year, prerequisites, rpCost, unlockIds, modifierDefs), ResearchProject(id, techId, weight, progressRP, state), DesignDraft(id, kind, chassisId, moduleSlots, mioId, revision), DesignRevision(id, draftId, revision, frozenStats, recipe, icCost, approvedTick), MIO(id, domain, xp, traitIds, designSlots, researchSlots, reservations)。
戦車: シャーシ/装甲/主砲/エンジン/懸架/砲塔/無線等。ソフト/ハード攻撃、装甲、貫徹、速度、燃料、信頼性、重量、IC、資源を算出。航空機: 機体/エンジン/武装/爆装/電子装備、航続、速度、空戦、対地/対艦、爆撃、燃料、信頼性。艦艇: 船体/機関/兵装/装甲/センサー、航続、速度、対艦/対空/対潜、輸送量。艦艇デザイナーは後続スコープ、既存海軍型番を先に使用する。モジュール定義は必須/任意slot、互換タグ、重量、動力、技術、コスト、性能効果。信頼性0..1、重量>許容、動力不足、必須slot欠落は承認不可。航空航続不足は設計上限とは別の任務制約。性能評価の演算順を基礎→モジュール加算→重さ/動力→MIO→clampとして固定し、凍結statsを旧型に再計算しない。

RP = 研究に専従する有資格者×教育効率×識字×施設稼働×係数。初期上限2枠、技術者数と施設を超えてRPを増やさない。重みは正整数1..10、開始/停止/取消の変更は次日反映。前提技術は完了済みのみ、完了効果は翌日有効。年代先行はdesignの式、MIO等の研究支援bonus合計30%を暫定上限とする（施設稼働は基礎RPのみ、総RP内で支援を配分）。設計リビジョンのMIO性能補正は研究予算に流用しない。MIO経験は完了した研究/実製造量に比例、特性解禁はDAG、支援枠は排他予約。装備改修は新revisionを明示し、在庫交換・部隊refitの資源とICを実消費。
コマンド: startResearch, setResearchWeight, pauseResearch, cancelResearch, createDesignDraft, editDesignModule, validateDesign (query), approveDesign, retireDesign, assignMIO, unlockMIOTrait, refitUnit。UI: 技術ツリー、RP配分、年代ペナルティ、設計エディタ、比較・不足理由、MIO、製造→配備トレース。テストRND-01 DAG/未知ID、02 RP保存、03 不正設計拒否、04 revision不変、05 MIO枠、06 設計→生産→配備。

## MIL — 陸海空軍・補給・作戦
Formation(id, countryId, kind, parentId, memberIds), Operation(id, revision, ownerId, type, state, targets, assignedIds, authorization, priority), SupplyNode(id, provinceId, sourceCapacity, stock), SupplyEdge(id, from, to, mode, dailyCapacity, access), MissionReservation(id, holderId, timeWindow, personnel, equipment, fuel, route), Battle(id, locationId, participants, startSnapshotTick, substep), DamageEvent(id, reason, targetId, amount, tick, substep)。
既存師団/軍団/軍集団/前線/駐屯を継承し、作戦階層だけを統合する。前線は隣接敵/潜在敵境界、攻勢線は目標地域、防衛は守備点/優先度、駐屯は港・都市・拠点を対象とする。再配置は手動優先、合法経路、到着予測、守備枠、補給を評価。移動/攻勢の承認は国・作戦revision・戦争/通過権を実行時検証。平時の準備は可能、攻撃は戦争+承認。明示解除まで手動hold保持。AIの自動判断は既存コマンドを使用し、難易度は評価能力/優先度を主に変える（既存資源ボーナスは移行完了時見直す）。
補給グラフはCSR、港/鉄道/道路/輸送船をedge capacityで表現。配送は品目量×輸送換算係数で容量消費、軍/民間輸送間の同一船団二重使用なし。フェーズ2の約定前に軍事保護枠と民間枠を共通edge ledgerで予約し、フェーズ4で未使用軍事枠を当日出荷可能な民間待ち注文へ解放する。優先度→IDで配賦、輸送中は消費不可。グラフrevision変化でキャッシュ無効。作戦・補給は別予約。補給不足は有効戦力、組織率回復、燃料、損耗に反映し同一要因を二重乗算しない。

陸戦: 6h snapshot→参戦幅配分→双方損害計算→残存量でclamp→同時適用→撤退/包囲/占領候補。地形幅・天候・昼夜・航空・補給・装甲貫徹の定義はpackの係数表。戦闘係数はdesign式、各兵器損害/人員損害は別ledger。補充は当該substepの交戦部隊に行わない。撤退先なしは包囲/降伏判定、捕虜と戦死を区別。海軍: patrol/escort/intercept/invasionSupport/repair、海域の制海評価は任務可能艦と補給から算出、港の乗下船容量と輸送船の予約で上陸を制限。航空: superiority/intercept/CAS/strategicBombing/navalStrike/recon、基地能力・航続・天候・燃料・搭乗員・稼働機数の最小制約。1機を同じ時間帯に複数任務へ使用しない。空戦後に生存機だけが支援、爆撃損害は翌日工業に反映。
コマンド: assignFormation, createFront, setOffensiveLine, authorizeOperation, pauseOperation, setGarrison, setSupplyPriority, assignNavalMission, planInvasion, assignAirMission, cancelMission。既存UI軍団ドックを維持。UI: 作戦描画、配置診断、計画/実行状態、戦闘幅/組織率、補給・制海・制空マップ、港/基地、損害トレース。テストMIL-01 手動保護、02 失効承認、03 共有容量、04 同時戦闘、05 退却/捕虜、06 海空重複予約、07 港上陸→補給。

## OCC — 占領・外交・復興
OccupationRecord(provinceId, legalOwnerId, controllerId, occupationPolicyId, candidateId, progress, resistance, compliance, garrisonReservationId), OccupationRights(assetId, operatorId, taxCollectorId, extractionShare, effectiveTick), PeaceTerm(id, warId, provinceIds, recipientId, assetTransfers, citizenshipRule, debtTransfers, state)。
占領候補は戦闘結果と実効地上支配から更新、複数攻撃者は共同作戦/同盟規則で一意決定（同率ID順）。進捗は0..1。必要期間はpack設定にし、初期値は現行rapid-province-captureの設定との突合後に確定する。守備再開時は進捗停止、候補撤退・支配喪失・停戦で解除。controller確定で地図と補給revisionを更新しownerは講和まで維持。占領による自動国籍変更禁止。操業者/徴収権は権利台帳で一意化し、物理稼働量×rightsShare×policyCap×coverage×(1-.4R/100)×(.5+.5C/100)で取得（前日R/C、一回のみ）。行政費は別現金台帳。未配分は残存または未生産として扱い消滅を捏造しない。
政策候補: 民政/限定徴発/強制統制。必要駐屯量、資源取得上限、行政費、抵抗・順応補正はpackで定義。強い統制は短期取得増と長期抵抗・行政費増のトレードオフ。駐屯coverage=min(人員充足,装備充足,補給充足)、必要量0の場合1。抵抗/順応はdesign式、事件は地域別PCG32とcooldown、被害は実在量上限。占領後の救済・修理は通常建設/財政経路を使う。講和・解放・併合・傀儡化は権限/戦況/条約で確認し、国ID、資産、POP、債務、部隊、駐屯の移管を一回のtransactionで確定。傀儡は別CountryIDと外交関係で表現、所有を宗主国と同一視しない。
コマンド: setOccupationPolicy, allocateGarrison, proposePeaceTerms, acceptPeaceTerms, liberateCountry, transferAdministration。UI: 抵抗/順応マップ、徴収内訳、駐屯不足、被害、修理、講和前後の資産/人口/国境プレビュー。テストOCC-01 進捗取消、02 権利一意、03 駐屯不足、04 抵抗事件冪等、05 講和/解放保存。

## 横断受入シナリオ（実装順序に依存）
- E2E-01 総動員→労働不足→生産/税収低下→補充→復員→雇用回復。ただし失業/設備不足があれば完全回復を保証しない。
- E2E-02 禁輸→輸送停止→資源不足→製造縮退→備蓄/代替輸入→復旧。全現金/物量保存。
- E2E-03 研究→承認設計→ライン切替→製造→倉庫→師団refit→戦闘。旧型の性能と在庫は不変。
- E2E-04 政策否決→危機→内戦→講和。国家参照・債務・POP・資産の二重取得なし。
- E2E-05 海上輸送→上陸→港確保→補給→航空支援→占領→抵抗→復興。承認と容量と損耗の整合。
- E2E-06 途中セーブ・ロード→再開hash一致、UIの古いrevisionコマンド拒否、監査失敗rollback。
- 各テストIDは実装PRでファイル・test名・CI runにリンクする。数値目標は成功したテスト結果と区別し、未実装を合格扱いしない。

## DPL / WAR / PCE / DEV / AI の詳細化
外交・講和のWarID/陣営/条項、成長・維持費・復興、AIの権限と継続能力は `war-diplomacy-and-development.md` を参照。旧二国戦争・自動併合・demand配列は統合世代の正本として再利用しない。POPと資産の移管は既存台帳を使用し別の正本を作らない。
