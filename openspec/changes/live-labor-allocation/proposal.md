# 実ゲームの排他的民間労働配分
## Why
#115で軍務と未配備上限を整合したが、工業・研究・建設は同じ民間労働力を独立に利用できる。完全地域POPに先行して既存集約人口から有限配分を導入する。
## What Changes
- 日次開始時の民間労働力を整数人数へ投影し、工業、研究、建設、サービスへ排他予約。
- 工業・研究の充足率を実出力に適用、建設は人員・所有支配・資金を再検証。
- 国家予算UIに推定配分を表示。RulesetVersion更新。
## Capabilities
### New Capabilities
- `live-labor-allocation`: 有限民間労働配分。
## Impact
runtime/engine/systems/UI/tests。保存構造v23不変、完全地域POP・実雇用会計は後続。