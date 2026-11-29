## ADDED Requirements

### Requirement: シナリオ固有の研究装備カタログ
技術・装備定義はWorldStateごとのpack由来データを参照しなければならない（SHALL）。研究・生産・倉庫・戦闘・交換・コマンド検証・UIは他worldのカタログを参照してはならない（SHALL NOT）。

#### Scenario: 同じIDで異なる係数
- **WHEN** 同じ技術IDと装備IDで係数の異なる2つのworldを生成して交互に操作する
- **THEN** それぞれの研究効果・装備品質・生産・倉庫・UIは自worldの定義を用いる

#### Scenario: 空の装備カタログ
- **WHEN** 装備カタログを持たないworldを後から生成する
- **THEN** 既存worldの装備カタログは消えず、新worldは当該装備を不明として扱う

### Requirement: カタログの復元と入力分離
技術・装備定義は初期構築と保存復元の両方で対象packから複製し（SHALL）、セーブデータにカタログの別正本を作ってはならない（SHALL NOT）。

#### Scenario: 他worldの作成後に復元
- **WHEN** Aを保存してBを作成した後にAを復元する
- **THEN** AはAのpack定義を使用し、既存の保存形式と状態ハッシュを維持する
