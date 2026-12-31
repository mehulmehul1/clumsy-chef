---
id: concept-dual-layer-skill-expression
title: "初心者クリア保証と上級者マニアックプレイの両立（二層構造設計）"
candidate_id: "concept_dual_layer_skill_expression"
source_file: "original repository sources/raw (not shipped, see CREDITS.md)"
semantic_cluster: onboarding-and-learning
---

# 初心者クリア保証と上級者マニアックプレイの両立（二層構造設計）

## Summary
基本操作だけでクリアできる土台を残したまま、任意習得可能な多機能システムを上乗せして上級者の満足度を満たせ。

## SOURCE
No explicit claim field extracted; consult raw source. Exact attribution is unverified.

## GENERALIZED
必須要件（クリティカルパス）は極めて低くシンプルに保ち、選択要件（オプショナルな機能・テクニック）でスキルの差別化と深みを提供する。

## AGENT
初心者に新システムを強制しないことが最重要。UIやチュートリアルで新システムを義務化すると初心者は離脱する。

## Why it matters


## Use with context
- Domains: Action, Combat System, Game Balance
- Phases: Concept, System Design, Playtesting
- Trigger: 戦闘システムやキャラクター能力の追加・拡張を設計するとき

## Agent questions
- 新機能は『必須化』されていないか？
- 基本アクションのみのプレイヤーと、新機能を極めたプレイヤーの双方が楽しめるか？

## Suggested actions
- 能力なし状態でのクリティカルパス検証テストコード／シナリオを作成する。
- 高度な能力・技の入力難度とリターンを段階的に設計する。

## Review criteria
- コアシステム未使用でもクリア可能であること。
- コアシステム使用時にプレイの多様性と手応えが向上していること。

## Anti-patterns
- 追加した複雑なシステム（属性相性、複雑な派生技等）を使わなければボスにダメージが通らない仕様。
- 初心者が覚えるべき操作リストを序盤に大量提示するチュートリアル。

## Tradeoffs and exceptions
- Tradeoff: 
- Exception: 最初から競技志向・ハードコア層のみをターゲットにしたタイトル。

## Check it in Spawn 7
- `play` as a new player: `players: 2` gives one who is new there; record what the first `look` shows before any press, and how many seconds until the first act lands (`clock.now`).
- Spawn has no loading screen or splash before play: the first minute starts where `you.yml`'s `at` stands and faces, so look from exactly there.
- Check the teaching on `glass: 'phone'` too: a hint naming a key is wrong on glass; a button's `.label` says what to press here.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.

## Provenance boundary
SOURCE is extracted from an AI Studio intermediate note, not a verified quotation. Confirm wording and timestamps against the original video before citation.
