# Workerの原子的日次進行と復旧

## Why
複数日の進行中に例外が起きると部分確定をUIが認識できず、未適用命令数や進行待機が不整合になる。#110の原子的Tickを実Workerで使用し、日単位の確定境界を明示する。

## What Changes
- 現行プレイ可能packのWorkerでatomicTicksを有効化。
- 単一step要求に確定日数、消化命令数、最新確定snapshot、失敗理由を応答。
- UIで同時step送信を抑止し、障害時は一時停止。自動再試行しない。
- 復元不可能なsnapshot障害はセッションを停止する。

## Capabilities
### New Capabilities
- `worker-atomic-tick-recovery`: 日単位の確定・同期・障害復旧。

## Impact
worker、engineClient、pacer、core、tests。セーブ形式・計算式は不変。