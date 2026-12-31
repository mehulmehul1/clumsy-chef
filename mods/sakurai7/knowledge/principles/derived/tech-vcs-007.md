---
id: tech-vcs-007
title: "多人数分散開発におけるファイル排他制御と「先祖返り」自動検知"
candidate_id: "TECH-VCS-007"
source_file: "original repository sources/raw (not shipped, see CREDITS.md)"
semantic_cluster: technical-implementation
---

# 多人数分散開発におけるファイル排他制御と「先祖返り」自動検知

## Summary
アセット管理ツールで編集権限（ロック/マージ）を厳密化し、更新上書きによる「先祖返り（過去バージョンへの逆戻り）」を防止せよ。

## SOURCE
何百人ものスタッフが同一プロジェクトを触る場合、ファイルはサーバー上で監視される。編集時にファイルをロックし、編集後にサーバーに上げてロック解除する。二重編集が起きた場合はツールがマージ（縫い合わせ）を試みるが、矛盾がある場合は手動編集が必要。理屈上はこれで問題ないはずだが、現場ではなぜか他人の変更が消えて古い状態に戻る「先祖返り」が頻発する。バックアップを保持し、異変に即座に気づける体制が必要。

## GENERALIZED
バイナリアセットや大規模データは自動マージが破綻しやすいため、ロック機構（P4のexclusive checkoutやLFS lock等）を適切に適用し、リビジョン不整合時の警告プロセスを設ける。

## AGENT
Git LFS / Perforce Helix Coreにおけるバイナリファイルのロック運用、および自動マージ失敗時の3-way mergeレビューの徹底。

## Why it matters
数週間の調整やバグ修正が、別作業者の不用意な上書きによって予告なく消滅し、修正済みバグの再発や原因究明の工数浪費を引き起こす。

## Use with context
- Domains: バージョン管理, CI/CDパイプライン, チーム開発プラクティス
- Phases: 量産期, デバッグ期, 多人数開発全般
- Trigger: ファイルコミット、マージコンフリクト解決、アセットパイプライン設定時

## Agent questions
- この変更によって、直近で他者が加えた変更が消去（先祖返り）されていないか？
- マージ不能ファイルに対して適切なロック/チェックアウトが行われているか？

## Suggested actions
- コミット対象ファイルの直近コミット履歴を走査し、差分で大幅な巻き戻りがないか検証する。
- バイナリアセットのコンフリクトを検知した場合、自動解決を中止して人間へのエスカレーションを促す。

## Review criteria
- マージコミットにおいて直近の他者修正が意図せず消去されていないこと

## Anti-patterns
- バイナリファイルに対して複数人が同時に編集を行い、後からコミットした側が前者の作業を完全に上書き消去する。
- マージコンフリクト発生時に、内容を理解せずに「自分側の変更を優先」ですべて強制上書きする。

## Tradeoffs and exceptions
- Tradeoff: 
- Exception: 

## Check it in Spawn 7
- Spawn holds 60 fps on phones as the bar: `spawn player f3 <player>` says where a slow frame's time goes; `spawn here` shows how the game runs for real players.
- Count what runs per step: a loop over all things each step, a mesh rebuilt per value, a shader on every pixel; the fix is fewer things or cheaper ones, never a quality menu (the engine scales the picture, `detail`).
- No graphics/quality menu or device check in a Spawn game: the engine scales the picture by `detail`; options the game keeps are its own rules, few.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.

## Provenance boundary
SOURCE is extracted from an AI Studio intermediate note, not a verified quotation. Confirm wording and timestamps against the original video before citation.
