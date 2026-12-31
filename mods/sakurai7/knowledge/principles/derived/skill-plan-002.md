---
id: skill-plan-002
title: "ファーストプレイ3分以内のゲームプレイ直接導入"
candidate_id: "SKILL-PLAN-002"
source_file: "original repository sources/raw (not shipped, see CREDITS.md)"
semantic_cluster: onboarding-and-learning
---

# ファーストプレイ3分以内のゲームプレイ直接導入

## Summary
ゲーム起動後、長大なOP映像や前置きを排し、3分以内（できれば即座）に核となる操作へプレイヤーを引き込め。

## SOURCE
No explicit claim field extracted; consult raw source. Exact attribution is unverified.

## GENERALIZED
「Time to Fun（面白さに至るまでの時間）」を極小化する。世界観説明やキャラクタの生い立ちは、ゲームプレイの動機付けが発生した後に遅延提示（Just-in-Time Storytelling）する。

## AGENT
特に新規IPやインディー作品、ストアのトレイラー・デモ版において、最初の30秒〜3分でプレイコアを体感させられないゲームは離脱率（Chrun rate）が急増する。

## Why it matters
現代のプレイヤーは膨大な可処分時間の奪い合いの中にあり、映像を見るだけなら動画配信プラットフォームで事足りるため、ゲームでしか得られない「手触り」を即座に提供しなければ投了される。

## Use with context
- Domains: All Genres
- Phases: Concept, Level Design, Flow Design
- Trigger: 

## Agent questions
- ゲーム起動から最初のコントローラー操作までに何秒かかるか？
- プロローグをスキップしても、直後のゲームプレイだけで最低限の目的が伝わるか？

## Suggested actions
- ゲーム開始時の会話・カットシーンを冒頭30秒以内に抑え、直後にチュートリアル兼実践ステージを開始する。
- 物語のクライマックスや能力解放状態をプロローグバトルとして先行体験させる。

## Review criteria

## Anti-patterns
- ゲーム開始直後に10分以上の世界観テキストやカットシーンを強制鑑賞させる。
- タイトル画面からチュートリアル完了まで一度も能動的な操作をさせない。

## Tradeoffs and exceptions
- Tradeoff: 
- Exception: 

## Check it in Spawn 7
- `play` as a new player: `players: 2` gives one who is new there; record what the first `look` shows before any press, and how many seconds until the first act lands (`clock.now`).
- Spawn has no loading screen or splash before play: the first minute starts where `you.yml`'s `at` stands and faces, so look from exactly there.
- Check the teaching on `glass: 'phone'` too: a hint naming a key is wrong on glass; a button's `.label` says what to press here.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.

## Provenance boundary
SOURCE is extracted from an AI Studio intermediate note, not a verified quotation. Confirm wording and timestamps against the original video before citation.
