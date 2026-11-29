## ADDED Requirements

### Requirement: シナリオ内容の同一性検証
v22以降のセーブはシナリオのmanifest、州、国家、経路、関係、技術、装備、イベント、海域定義に基づく指紋を含み（SHALL）、不一致のpackへの復元を拒否しなければならない（SHALL）。

#### Scenario: 同じIDで内容が異なる
- **WHEN** 技術係数や装備性能、イベント、国家、経路のいずれかを変更したpackで復元する
- **THEN** v22の復元は拒否され、稼働中のworldは変更されない

#### Scenario: 意味内容が同一
- **WHEN** 評価順に影響しないJSONオブジェクトキー順、baseUrl、チェックサム検証有無のみが異なるpackで復元する
- **THEN** 指紋は一致し、その他の検証に合格すれば復元できる

### Requirement: 構築時シナリオの固定
worldを構築したpackの指紋をruntimeに保持し（SHALL）、異なる指紋のpackでの保存を拒否しなければならない（SHALL）。

#### Scenario: 入力packの変更
- **WHEN** world生成後に呼び出し元が元のpackを変更する
- **THEN** 既存engineのpack・カタログと保存時指紋は変わらない

### Requirement: 旧セーブの検証境界
v4〜v21は既存の指紋・状態検証経路を保持する（SHALL）。新指紋の完全性保証を旧版へ遡及してはならない（SHALL NOT）。

#### Scenario: v21からの再保存
- **WHEN** 有効な旧セーブを同じpackで読み込み再保存する
- **THEN** v22の指紋が生成され、以降はシナリオ内容変更を検知できる
