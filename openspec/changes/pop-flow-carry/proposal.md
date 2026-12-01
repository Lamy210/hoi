# Why
現行の州人口の純増減は確率丸めであり、統合POPの出生・自然死・加齢別イベントに必要な決定論的残差を保持していない。小規模cohortの期待値を毎期切り捨てない純粋計算を先行する。

# What Changes
- 期あたり100万分率、stream別残差、整数人数をBigIntで計算する。
- 入力検証、独立stream、未実行streamの保持、順序独立の回帰を追加する。
- 現行WorldState・セーブ・rulesetを変更しない。人口イベント発行・永続化・軍務との原子適用は後続。

# Impact
- Affected specs: pop-flow-carry
- Affected code: src/engine/core/popFlowCarry.ts, tests/unit/pop-flow-carry.test.ts
