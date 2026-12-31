#!/usr/bin/env python3
"""Find Sakurai Skills principle records for a question, without loading all 194.

  python3 mods/sakurai7/tools/find.py jump feels floaty            ranked records for these words
  python3 mods/sakurai7/tools/find.py --skill game-feel-review hit  only the clusters that skill covers
  python3 mods/sakurai7/tools/find.py --cluster audio-and-music     a whole cluster
  python3 mods/sakurai7/tools/find.py --show <id>                   one record whole
  python3 mods/sakurai7/tools/find.py --clusters                    clusters and counts

English words also match the Japanese-language records through a small glossary (GLOSS below).
Each hit prints id, cluster, title, summary and its file; read the file before citing it."""
import os, re, sys, glob
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "knowledge", "principles")
GLOSS = {
 "feedback": ["フィードバック", "手応え", "反応"], "feel": ["手応え", "気持ちよさ", "操作感"], "hit": ["ヒット", "攻撃", "ダメージ", "命中"],
 "jump": ["ジャンプ"], "camera": ["カメラ"], "sound": ["サウンド", "音", "効果音", "SE"], "audio": ["サウンド", "音"], "music": ["音楽", "BGM", "曲"],
 "ui": ["UI", "インターフェース", "画面", "メニュー"], "menu": ["メニュー"], "hud": ["HUD", "UI", "表示"], "tutorial": ["チュートリアル", "説明"],
 "onboarding": ["チュートリアル", "初心者", "導入", "初見"], "beginner": ["初心者", "初見", "ビギナー"], "difficulty": ["難易度", "難しさ"],
 "death": ["死", "ミス", "即死"], "fail": ["失敗", "ミス"], "retry": ["リトライ", "やり直"], "enemy": ["敵"], "boss": ["ボス"],
 "combat": ["戦闘", "バトル", "攻撃"], "fight": ["格闘", "対戦", "戦闘"], "combo": ["コンボ"], "multiplayer": ["マルチ", "対戦", "協力", "複数人"],
 "effect": ["エフェクト", "演出"], "effects": ["エフェクト", "演出"], "fx": ["エフェクト"], "flash": ["フラッシュ", "点滅", "明滅"],
 "animation": ["アニメーション", "モーション"], "motion": ["モーション", "動き"], "pose": ["ポーズ"], "timing": ["タイミング", "フレーム"],
 "controls": ["操作", "入力", "ボタン"], "input": ["入力", "ボタン"], "button": ["ボタン"], "responsive": ["反応", "レスポンス"],
 "readability": ["視認性", "読み", "見やす", "わかりやす"], "readable": ["視認性", "見やす"], "color": ["色", "カラー"], "contrast": ["コントラスト", "明暗"],
 "graphics": ["グラフィック", "見た目", "描画"], "visual": ["視覚", "見た目", "ビジュアル"], "pacing": ["テンポ", "ペース", "緩急"], "tempo": ["テンポ"],
 "reward": ["報酬", "ご褒美", "達成"], "motivation": ["モチベーション", "動機"], "risk": ["リスク"], "choice": ["選択"], "loop": ["ループ", "サイクル"],
 "concept": ["コンセプト", "企画"], "scope": ["規模", "ボリューム", "仕様"], "cut": ["削", "カット"], "spec": ["仕様", "仕様書"],
 "team": ["チーム", "スタッフ"], "director": ["ディレクター", "監督"], "decision": ["決定", "判断"], "prototype": ["プロトタイプ", "試作"],
 "polish": ["調整", "仕上げ", "ブラッシュアップ"], "performance": ["処理", "負荷", "フレームレート", "最適化"], "loading": ["ロード", "読み込み"],
 "trailer": ["トレーラー", "PV", "映像"], "marketing": ["宣伝", "広報", "プロモーション"], "screenshot": ["スクリーンショット", "画像"],
 "level": ["ステージ", "レベル", "マップ"], "stage": ["ステージ"], "map": ["マップ"], "time": ["時間"], "player": ["プレイヤー", "遊び手"],
 "accessibility": ["アクセシビリティ", "配慮"], "text": ["テキスト", "文字"], "font": ["フォント", "文字"], "voice": ["ボイス", "声"],
}
SKILLS = {  # each domain skill's clusters
 "game-concept": ["concept-and-direction", "game-essence", "player-centered-design"], "core-loop-design": ["motivation-and-reward", "pacing-and-time", "risk-and-choice"],
 "gameplay-review": ["risk-and-choice", "motivation-and-reward", "difficulty-and-accessibility", "game-essence"], "controls-review": ["controls-and-response"],
 "game-feel-review": ["feedback-and-game-feel", "controls-and-response"], "difficulty-review": ["difficulty-and-accessibility", "risk-and-choice"],
 "onboarding-review": ["onboarding-and-learning", "clarity-and-readability"], "level-flow-review": ["pacing-and-time", "motivation-and-reward"],
 "ui-ux-review": ["clarity-and-readability", "onboarding-and-learning"], "graphics-readability-review": ["graphics-and-visual-design", "clarity-and-readability"],
 "animation-review": ["animation-and-motion"], "camera-effects-review": ["camera-and-effects"], "audio-review": ["audio-and-music"],
 "presentation-review": ["graphics-and-visual-design", "animation-and-motion", "camera-and-effects", "audio-and-music", "marketing-and-presentation"],
 "marketing-presentation-review": ["marketing-and-presentation"], "specification-review": ["specification-and-communication"],
 "production-review": ["production-management", "specification-and-communication", "creator-workflow"], "team-direction": ["team-and-decision-making", "creator-workflow"],
 "scope-review": ["scope-and-prioritization", "production-management"], "polish-review": ["quality-and-polish", "feedback-and-game-feel"],
 "performance-review": ["technical-implementation"], "prototype-review": ["creator-workflow", "concept-and-direction"], "sakurai-review": [],
}
def load():
    out = []
    for f in sorted(glob.glob(os.path.join(ROOT, "*.md")) + glob.glob(os.path.join(ROOT, "derived", "*.md"))):
        t = open(f, encoding="utf-8").read(); fm = {}
        m = re.match(r"---\n(.*?)\n---\n", t, re.S)
        if m:
            for line in m.group(1).splitlines():
                k, _, v = line.partition(":"); fm[k.strip()] = v.strip().strip('"')
        sec = lambda name: (re.search(r"## " + name + r"\n(.*?)(?=\n## |\Z)", t, re.S) or [None, ""])[1].strip()
        out.append({"id": fm.get("id", os.path.basename(f)[:-3]), "title": fm.get("title", ""), "cluster": fm.get("semantic_cluster", "core"),
                    "summary": sec("Summary"), "context": sec("Use with context"), "body": t, "file": os.path.relpath(f, os.getcwd())})
    return out
def terms(words):
    ts = []
    for w in words:
        ts.append(w.lower()); ts += GLOSS.get(w.lower().rstrip("s"), []) + GLOSS.get(w.lower(), [])
    return list(dict.fromkeys(ts))
def score(r, ts):
    s = 0
    for t in ts:
        tl = t.lower()
        s += 4 * r["title"].lower().count(tl) + 3 * r["summary"].lower().count(tl) + 2 * r["context"].lower().count(tl) + min(3, r["body"].lower().count(tl))
    return s
def show(r, full=False):
    if full: print(r["body"]); return
    print(f"{r['id']}  [{r['cluster']}]\n  {r['title']}\n  {r['summary'][:220]}\n  {r['file']}\n")
def main(a):
    recs = load()
    if not a or a[0] in ("-h", "--help"): print(__doc__); return
    if a[0] == "--clusters":
        from collections import Counter
        for c, n in sorted(Counter(r["cluster"] for r in recs).items()): print(f"{n:4}  {c}")
        return
    if a[0] == "--show":
        hit = [r for r in recs if r["id"] == a[1]] or [r for r in recs if a[1] in r["id"]]
        for r in hit[:1]: show(r, True)
        if not hit: print("no record", a[1])
        return
    top, clusters = 8, None
    if "--top" in a: i = a.index("--top"); top = int(a[i + 1]); del a[i:i + 2]
    if "--cluster" in a: i = a.index("--cluster"); clusters = [a[i + 1]]; del a[i:i + 2]
    if "--skill" in a: i = a.index("--skill"); clusters = SKILLS.get(a[i + 1]) or None; del a[i:i + 2]
    pool = [r for r in recs if not clusters or r["cluster"] in clusters or r["cluster"] == "core"]
    ts = terms(a)
    ranked = sorted(pool, key=lambda r: -score(r, ts)) if ts else [r for r in pool if r["cluster"] != "core"] + [r for r in pool if r["cluster"] == "core"]
    ranked = [r for r in ranked if not ts or score(r, ts) > 0][:top] or pool[:top]
    for r in ranked: show(r)
if __name__ == "__main__": main(sys.argv[1:])
