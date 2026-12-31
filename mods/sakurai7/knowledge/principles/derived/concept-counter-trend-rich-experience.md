---
id: concept-counter-trend-rich-experience
title: "市場トレンドの逆張りとハード特性特化による骨太体験の構築"
candidate_id: "concept_counter_trend_rich_experience"
source_file: "original repository sources/raw (not shipped, see CREDITS.md)"
semantic_cluster: concept-and-direction
---

# 市場トレンドの逆張りとハード特性特化による骨太体験の構築

## Summary
ライト・カジュアル偏重のプラットフォーム市場にあえて逆張りし、コアゲーマーを満足させる骨太かつハード特性特化の作品を設計せよ。

## SOURCE
No explicit claim field extracted; consult raw source. Exact attribution is unverified.

## GENERALIZED
競合がカジュアルや簡易操作に流れている時こそ、ハードウェアの固有機能（立体視、タッチパネル等）を限界まで使い倒した本格的・高密度なゲーム体験に勝機がある。

## AGENT
ただし単に難しくするのではなく、初心者が挫折しない『悪魔の釜（超細かな難易度設定）』のようなきめ細やかなセーフティネットを必ず同居させる。

## Why it matters


## Use with context
- Domains: Product Strategy, Core Action, Difficulty Design
- Phases: Concept, System Design
- Trigger: 新規プラットフォームのローンチタイトルや、新ハード向け企画を立案・設計するとき

## Agent questions
- ハードウェア固有のインターフェースを極限まで活かしたゲーム性になっているか？
- カジュアルトレンドに対して明確な差別化（リッチさ・手応え）を提示できているか？

## Suggested actions
- ハードウェアの独自入力（タッチ、ジャイロ等）をコアアクションのエイミングに割り当てる。
- 難易度とドロップ報酬が連続的に連動するリスクベット型難易度システムを構築する。

## Review criteria
- 他ハードでは味わえない操作感と、コアゲーマーを唸らせるリッチな手応えが両立していること。

## Anti-patterns
- ハードの性能や市場トレンドを表面だけなぞり、底の浅いミニゲーム集にしてしまうこと。

## Tradeoffs and exceptions
- Tradeoff: 
- Exception: 最初から非ゲーマー層の導入のみを目的とする実用・教育系タイトル。

## Check it in Spawn 7
- Read `design.md` and `world.config.yaml` (name, description, cover) and `look` the first frame: do they promise the same game?
- `play` the core verb for 30 s: does what a player does match the sentence in the description?
- Touch: `look` with `glass: 'phone'` and press with `hand.finger(0)`; thumb boxes 48 px or more, clear of `canvas.safeArea`'s edges.
- No graphics/quality menu or device check in a Spawn game: the engine scales the picture by `detail`; options the game keeps are its own rules, few.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.

## Provenance boundary
SOURCE is extracted from an AI Studio intermediate note, not a verified quotation. Confirm wording and timestamps against the original video before citation.
