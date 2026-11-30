## ADDED Requirements

### Requirement: 実ゲームルール識別
新規v23セーブはschemaとscenarioFingerprintに加えて現在のrulesetVersionを保持しなければならない（SHALL）。対応外の識別子を持つ状態を実行してはならない（SHALL NOT）。

#### Scenario: 対応外ルールのセーブ
- **WHEN** v23のrulesetVersionが欠落または実装と異なる
- **THEN** CRCが正しくてもロードを拒否し既存worldを維持する

#### Scenario: 同じルールで再開
- **WHEN** 現在ルールのセーブを同じpackへロードする
- **THEN** 同一ルール識別子で復元し従来の決定論的再開を維持する

### Requirement: 開発期旧形式移行
v4〜22の既存移行経路は維持しなければならない（SHALL）。過去ルールの同一性が確認済みであると扱ってはならない（SHALL NOT）。

#### Scenario: v22からの移行
- **WHEN** rulesetVersionを持たない正当なv22をロードする
- **THEN** 現在のルールで復元し次回保存時にv23識別子を付ける

### Requirement: ルール変更の識別
実ゲームの決定論的結果を変える変更ではrulesetVersionを更新しなければならない（SHALL）。

#### Scenario: 同値最適化
- **WHEN** 実行結果を変えない性能改善のみを行う
- **THEN** ルール識別子を維持できる
