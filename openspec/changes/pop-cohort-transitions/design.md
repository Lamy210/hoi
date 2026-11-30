# Design
- 統合契約のprovinceId/citizenshipId/ageBand/occupation/status/residenceStatus/literacyBandを採用。IDと識字区分は空でない文字列としpackの参照検証は統合側の責任。疎集約なので0件行・重複キーを拒否。JSON tupleで区切り文字衝突を防止し文字列比較でcanonical順序を固定。
- 初期化はpackが指定する年齢比率（整数basis points、計10000）をBigIntで最大剰余配分し、余り同値は年齢順。25/60/15はテスト例のみ。実際の初期比率は未決定。
- 同tickのevent ID重複を拒否。出生は子供・民間・未就業へのcredit、自然死と戦死はdebit、高齢化は隣接年齢帯へ振替、移住は民間/予備役の所在地と居住状態のみ変更。年齢変化で軍務・職業を自動消去しない。新規動員・就業の適格判定は後続。
- 全debitは開始stock以下、同batchの出生/移住/高齢化で到着した人数は再使用不可。BigIntは内部集計のみ、出力は非負安全整数。失敗は入力を変更しない。世界総数after=before+births-naturalDeaths-warDeaths、年齢/移住は振替。入力順に依存しない。
- 例: 110人から出生4、自然死2、戦死3、加齢11、移住10なら109人。移住で国籍は変わらない。100人に60と41の出発イベントは拒否する。
- 現時点ではイベントの計算器のみ。出生死亡率、月次端数carry、移住経路・受入枠、軍務/死亡の予約連動、永続event履歴と再送防止、hash/save/UI、既存stateからの切替は未実装。現在の純自然増減を出生と死亡へ恣意的に分解しない。#117とCI復旧を先に確定する。