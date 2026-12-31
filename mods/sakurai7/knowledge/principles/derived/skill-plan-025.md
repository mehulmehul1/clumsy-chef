---
id: skill-plan-025
title: "初心者導入における「手加減」の礼儀と敷居低減"
candidate_id: "SKILL-PLAN-025"
source_file: "original repository sources/raw (not shipped, see CREDITS.md)"
semantic_cluster: onboarding-and-learning
---

# 初心者導入における「手加減」の礼儀と敷居低減

## Summary
初心者の導入では屈辱感を与えず、適切な接待（手加減・アシスト）で成功体験と自発的リトライを促せ。

## SOURCE
No explicit claim field extracted; consult raw source. Exact attribution is unverified.

## GENERALIZED
「オンボーディングにおける心理的安全性（Psychological Safety）の確保」。初心者が自身の無力さに絶望してゲームを諦める（見切りをつける）のを防ぐため、不可視のセーフティネットや手加減システムを組み込む。

## AGENT
『マリオカート8 デラックス』の「ハンドルアシスト（コースアウト防止）」や「オートアクセル」のように、デフォルトでONになっており、上級者が任意で外せるUI設計が極めて有効。

## Why it matters
ゲームを始めたばかりの人間を容赦なく叩きのめしたり、手ほどきが過剰で主導権を奪ったりすると、そのジャンルやゲーム全体への嫌悪感を生んで二度と戻らなくなるため。

## Use with context
- Domains: PvP, Party Game, Racing, Action
- Phases: Accessibility, Matchmaking, Controls, Game Design
- Trigger: 

## Agent questions
- 初心者が初めてコントローラーを握った瞬間、操作不能で即死・脱落する構造になっていないか？
- 実力差のあるプレイヤー同士が遊んだ際、初心者が一方的な敗北感を味わわない救済ギミックがあるか？

## Suggested actions
- 初心者向けにコースアウト防止、自動照準、オートガードなどのアシスト機能を実装する。
- 手ほどきが長すぎて「連れて行かれている」感覚にならないよう、適度な自由度を残して成功を褒める。

## Review criteria

## Anti-patterns
- 対戦ゲームで初心者が入ってきた際、上級者が即死コンボで完封することを肯定・推奨するシステム。
- チュートリアルで一挙手一投足を拘束し、指示通りに動かないと1歩も進ませない過保護設計。

## Tradeoffs and exceptions
- Tradeoff: 
- Exception: 

## Check it in Spawn 7
- `play` as a new player: `players: 2` gives one who is new there; record what the first `look` shows before any press, and how many seconds until the first act lands (`clock.now`).
- Spawn has no loading screen or splash before play: the first minute starts where `you.yml`'s `at` stands and faces, so look from exactly there.
- Check the teaching on `glass: 'phone'` too: a hint naming a key is wrong on glass; a button's `.label` says what to press here.
- Many players: `play` with `players: 2` to `4`: each runs the text with its own `me`; check what one sees of the other's act.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.

## Provenance boundary
SOURCE is extracted from an AI Studio intermediate note, not a verified quotation. Confirm wording and timestamps against the original video before citation.
