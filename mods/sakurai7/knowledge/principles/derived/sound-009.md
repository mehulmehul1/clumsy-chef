---
id: sound-009
title: "アタックの即時最大化と残響（ディケイ・リリース）の抑制"
candidate_id: "SOUND-009"
source_file: "original repository sources/raw (not shipped, see CREDITS.md)"
semantic_cluster: audio-and-music
---

# アタックの即時最大化と残響（ディケイ・リリース）の抑制

## Summary
効果音は発声開始フレームで瞬時にピーク音量に達するようアタックを強め、後を引かないよう残響を短くカットする。

## SOURCE
ヒット音などの波形は最初からドカンと立ち上がり、残響はほどほどにする。サウンドチームから上がる音は立ち上がりが遅く（フェードイン気味）、残響が長いことが多い。多人数戦や高速な攻防で音が重なると洪水になり耳障りになる。ヒットストップが解ける前に主要な音を終わらせるのが理想。

## GENERALIZED
アクションゲームのSEは「即時フィードバック」と「後続音のための帯域開放」が命である。アタックタイムは極小（0〜数ミリ秒）、ディケイ/リリースは次のアクションに被らない長さに抑える。

## AGENT
SE波形編集でプリロール（無音・予兆部）を0カットし、Peakを先頭10ms以内に配置。ヒットストップフレーム数（例：5〜12F＝約80〜200ms）以内に減衰させる。

## Why it matters
アタックが遅いと操作への反応が遅延して感じられ、残響が長いと連撃や乱戦時に音が濁って何が起きているか判別不能になるため。

## Use with context
- Domains: SE波形編集, レスポンス向上, 乱戦音響制御
- Phases: SEオーサリング, バトルチューニング
- Trigger: 打撃音、射撃音、爆発音などのアクションSEアセット作成・調整時

## Agent questions
- 波形の立ち上がりに不要な隙間やスローなフェードインがないか？
- ヒットストップ中、あるいは連撃の次弾ヒットまでに主要音が減衰しているか？

## Suggested actions
- SEアセットの先頭無音部をトリミングし、トランジェントシェイパーでアタックを強調する。
- ディケイ/リリースタイムを短縮し、連打時にも音が濁らない波形エンベロープに整形する。

## Review criteria
- 連打攻撃（百裂脚等）時に個々の打撃感が分離して聞き取れるか
- ボタンを押した瞬間に遅延なく音が鳴ったと感じられるか

## Anti-patterns

## Tradeoffs and exceptions
- Tradeoff: 
- Exception: 

## Check it in Spawn 7
- Every `play` answer lists `sounds heard`: run each act once and check each has its own; silence on a hit, a pickup or a loss is a finding.
- Sound is lib/sound: `sound(name, where, how)` in a place is heard by distance; check a loud loop's `gain` against the act sounds, and hear the mix in a `spawn gpu` film if timing matters.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.

## Provenance boundary
SOURCE is extracted from an AI Studio intermediate note, not a verified quotation. Confirm wording and timestamps against the original video before citation.
