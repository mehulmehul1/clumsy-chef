---
id: concept-broadening-over-peak-competition
title: "頂点（ストイックな最速）を目指す設計から広がり（ハプニングと多軸評価）への転換"
candidate_id: "concept_broadening_over_peak_competition"
source_file: "original repository sources/raw (not shipped, see CREDITS.md)"
semantic_cluster: concept-and-direction
---

# 頂点（ストイックな最速）を目指す設計から広がり（ハプニングと多軸評価）への転換

## Summary
0.1秒の短縮を競う頂点集中型のレースではなく、ハプニングや育成・多軸評価で遊びが広がる設計にせよ。

## SOURCE
No explicit claim field extracted; consult raw source. Exact attribution is unverified.

## GENERALIZED
競争の軸を単一の『タイム』や『スコア』に絞ると先鋭化して初心者が脱落するため、偶発的なハプニング、多方向の育成、マス埋め型の実績によって『遊ぶこと自体が楽しい』広がりを提供する。

## AGENT
競技性を保ちつつも、パーティプレイとしての懐の深さを残すためのマトリクス型実績（クリアチェッカー）は、あらゆるジャンルに応用可能なモチベーション維持策。

## Why it matters


## Use with context
- Domains: Racing Games, Progression System, Game Mode Design
- Phases: Concept, Feature Design
- Trigger: レースや対戦ゲームのモード設計、達成目標・実績システムの構築時

## Agent questions
- プレイヤーの動機付けがタイムや勝敗だけに依存していないか？
- 偶然のプレイや試行錯誤が実績解除につながる仕組みがあるか？

## Suggested actions
- クリアチェッカー型の実績グリッドUIと達成判定ロジックを設計する。
- 勝敗とは独立したアクシデント・イベント発生ロジックをコース内に組み込む。

## Review criteria
- 腕前に差があるプレイヤー同士でも、ハプニングによって盛り上がれること。
- 敗北したプレイヤーにも何らかの実績進捗や楽しさが残ること。

## Anti-patterns
- 完璧なライン取り以外を一切認めない排他的なレースゲーム設計。
- 1位にならなければ何も報酬が得られないストイックすぎる報酬体系。

## Tradeoffs and exceptions
- Tradeoff: 
- Exception: 本格的なシミュレーター系レーシングゲームや、競技特化のeスポーツタイトル。

## Check it in Spawn 7
- Read `design.md` and `world.config.yaml` (name, description, cover) and `look` the first frame: do they promise the same game?
- `play` the core verb for 30 s: does what a player does match the sentence in the description?
- Many players: `play` with `players: 2` to `4`: each runs the text with its own `me`; check what one sees of the other's act.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.

## Provenance boundary
SOURCE is extracted from an AI Studio intermediate note, not a verified quotation. Confirm wording and timestamps against the original video before citation.
