# Design
- 軍務中のcohort（available/training/deployed/garrison/recovering/captive）は予約sliceの人数合計と完全一致する。民間と予備役は予約対象外。sliceはID/元cohortの現在キー/assignment kindとID/人数。複数sliceは同じ師団を参照できる。assignmentの実在・国籍・部隊所有権は呼出元が検証する。
- 新規予約は成人civilian/reserveからpool/training/unitへ移る。移管は明示された状態グラフに従い、一部の人数を別IDへ振り替えられる。戦闘から療養・捕虜へ移管し、復員は民間または予備役に戻す。確定死亡だけ人口を減らす。負傷・捕虜を死亡扱いしない。全遷移で居住州・国籍・年齢・職業・識字を保持（現在の戦場位置はunitの情報であり人口出身地とは区別）。
- 1batchは開始cohort/予約の残枠だけを消費する。新規sliceや到着人口は再消費不可。開始IDと新規IDの衝突、同batch event重複を拒否。入力を変更しない。BigIntの内部合計、非負安全整数出力、canonical順序を採用。世界人口after=before−確定死亡。例: 配備40を療養8/捕虜3/死亡5/復員4へ分けると配備20、世界人口は5減る。
- 一括移行案は現行部隊manpowerが連続値で出身cohort未記帳のため不採用。先行する純粋契約と実ゲームの一回の正本切替を分離する。既存の小数人力を黙って丸めたり戦死と解釈しない。
- 未実装: 既存予約の整数移管方針、動員権限と保護労働のgate、永続ID採番/再送watermark、自然死・加齢等と軍務台帳の同時更新、率・端数・UI/save/hash/WorldState統合。#119の人口遷移を軍務cohortへ独立適用して予約を壊さないよう統合側で同一原子的更新が必須。