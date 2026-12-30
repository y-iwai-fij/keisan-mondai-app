#!/usr/bin/env python3
"""できた音を faster-whisper で文字に起こし、読ませた文と比べる。使い方は README.md。"""
import argparse
import difflib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.dont_write_bytecode = True
import make_audio as M

PROMPT = "Ken, Yuki, Saki, Emma, Tom, Lucy, Mike, Mr. Brown, Ms. Green, Chiba, Nagano."

ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
        "fifteen sixteen seventeen eighteen nineteen").split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
ORD = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth",
       "nine": "ninth", "twelve": "twelfth"}


def num(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + (" " + ONES[n % 10] if n % 10 else "")
    if n < 1000:
        return ONES[n // 100] + " hundred" + (" " + num(n % 100) if n % 100 else "")
    if n < 1000000:
        return num(n // 1000) + " thousand" + (" " + num(n % 1000) if n % 1000 else "")
    return str(n)


def year(n):
    if 1100 <= n < 2000 or 2010 <= n < 2100:
        low = n % 100
        tail = "hundred" if low == 0 else ("oh " if low < 10 else "") + num(low)
        return num(n // 100) + " " + tail
    return num(n)


def ordinal(n):
    w = num(n).split()
    last = w[-1]
    w[-1] = ORD.get(last) or (last[:-1] + "ieth" if last.endswith("y") else last + "th")
    return " ".join(w)


def clock(m):
    h, mm = int(m[1]), int(m[2])
    if mm == 0:
        return num(h)
    return num(h) + (" oh " if mm < 10 else " ") + num(mm)


def normalize(text):
    """数字・時刻・短縮形などの書き方の違いをそろえて、語の並びにする。"""
    t = text.lower().replace("’", "'")
    t = re.sub(r"\bmr\.", "mister", t)
    t = re.sub(r"\bms\.", "miz", t)
    t = re.sub(r"(\d{1,2}):(\d{2})", clock, t)
    t = re.sub(r"(\d),(\d{3})", r"\1\2", t)
    t = re.sub(r"\b(\d+)(st|nd|rd|th)\b", lambda m: ordinal(int(m[1])), t)
    t = re.sub(r"\d+", lambda m: year(int(m[0])), t)
    t = re.sub(r"\bo'clock\b", "", t)
    for a, b in (("can't", "can not"), ("cannot", "can not"), ("won't", "will not"), ("let's", "let us"),
                 ("n't", " not"), ("'m", " am"), ("'re", " are"), ("'ve", " have"), ("'ll", " will"),
                 ("'d", " would")):
        t = t.replace(a, b)
    t = re.sub(r"\b(it|that|there|he|she|what|where|who|here|how)'s\b", r"\1 is", t)
    for a, b in (("e-mail", "email"), ("okay", "ok"), ("ms", "miz"), ("mr", "mister")):
        t = re.sub(rf"\b{a}\b", b, t)
    return re.findall(r"[a-z]+", t.replace("'", ""))


def sounds(text, tok):
    return re.sub(r"[^\w]|[ˈˌː]", "", tok.phonemize(re.sub(r"[^\w' ]", " ", text.lower()).strip()))


def differences(expected, heard, tok):
    """違う所の一覧 [(読ませた語, 起こした語)]。音が同じ別のつづりは違いに数えない。"""
    a, b = normalize(expected), normalize(heard)
    out = []
    if sounds(expected, tok) == sounds(heard, tok):  # whose と who's など
        return out, len(a)
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag == "equal":
            continue
        x, y = " ".join(a[i1:i2]), " ".join(b[j1:j2])
        if x.replace(" ", "") == y.replace(" ", ""):
            continue
        if x and y and re.sub(r"[ˈˌ ]", "", tok.phonemize(x)) == re.sub(r"[ˈˌ ]", "", tok.phonemize(y)):
            continue
        out.append((x, y, max(i2 - i1, j2 - j1)))
    return out, len(a)


def decode(path, sr=16000):
    """ffmpeg で波形にする（faster-whisper 付属の読み込みは、入っている av の版で落ちることがある）。"""
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "1",
                          "-ar", str(sr), "pipe:1"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype="<f4").copy()


def sound_problems(audio, sr, item):
    """長さ・無音・途中で切れていないか。"""
    out = []
    loud = np.flatnonzero(np.abs(audio) > 0.02)
    if not len(loud):
        return ["無音"]
    voiced = (loud[-1] - loud[0]) / sr
    n_words = sum(len(s["text"].split()) for s in item["segs"])
    if voiced < max(0.2, 0.18 * n_words):
        out.append(f"短すぎる（声 {voiced:.2f} 秒・{n_words} 語）")
    if item.get("word") and voiced > 2.0:
        out.append(f"単語にしては長い（声 {voiced:.2f} 秒・前置きが残った疑い）")
    # 尻の無音（0.3秒）が無ければ、途中で切れた疑い
    if np.abs(audio[-int(sr * 0.15):]).max() > 0.05:
        out.append("終わりが切れている疑い")
    if np.abs(audio).max() >= 0.999:
        out.append("音割れの疑い")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=M.ROOT / "eigo/data", type=Path)
    ap.add_argument("--out", default=M.ROOT / "eigo/audio", type=Path)
    ap.add_argument("--list", dest="list_path", type=Path)
    ap.add_argument("--ids", help="この id だけ調べる（カンマ区切り）")
    ap.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "small.en"),
                    help="モデル名か、ダウンロード済みのフォルダ")
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--all", action="store_true", help="小さい違いも出す")
    ap.add_argument("--report", type=Path, help="全部の起こし結果を JSON で残す")
    a = ap.parse_args()

    from concurrent.futures import ThreadPoolExecutor
    from faster_whisper import WhisperModel
    from kokoro_onnx.tokenizer import Tokenizer

    items, _ = M.build_items(a.data, M.load_readings())
    listing = json.loads((a.list_path or a.data / "audio.json").read_text(encoding="utf-8"))
    ids = set(a.ids.split(",")) if a.ids else None
    if ids is not None:
        items = [i for i in items if i["id"] in ids]
    model = WhisperModel(a.model, device="cpu", compute_type="int8",
                         cpu_threads=max(1, (os.cpu_count() or 1) // a.workers), num_workers=a.workers)
    tok = Tokenizer()

    def transcribe(item):
        name = listing.get(item["id"])
        if not name or not (a.out / name).exists():
            return item, None, ["音が無い"]
        if name != M.file_name(item):
            return item, None, ["問題の文が変わったのに、音が古い（make_audio.py を動かす）"]
        audio = decode(a.out / name)
        probs = sound_problems(audio, 16000, item)
        # 名前の手がかりは文のときだけ（単語では as が「Ms.」になるなど引っ張られる）
        segs, _ = model.transcribe(audio, language="en", beam_size=5,
                                   initial_prompt=None if item.get("word") else PROMPT,
                                   condition_on_previous_text=False)
        return item, " ".join(s.text.strip() for s in segs), probs

    with ThreadPoolExecutor(a.workers) as ex:
        results = list(ex.map(transcribe, items))

    big, check, small, records = [], [], [], []
    for item, heard, probs in results:
        expected = " ".join(s["text"] for s in item["segs"])
        single = item.get("word", False)
        diff, total = differences(expected, heard, tok) if heard is not None else ([], 0)
        shown = "、".join(f"「{x or '（無し）'}」→「{y or '（無し）'}」" for x, y, _ in diff)
        records.append({"id": item["id"], "expected": expected, "heard": heard,
                        "diff": [[x, y] for x, y, _ in diff], "problems": probs})
        if probs:
            big.append(f"{item['id']}  {'・'.join(probs)}  （{expected[:60]}）")
        if not diff:
            continue
        if single:
            check.append(f"{item['id']}  要確認  読ませた「{expected}」／起こした「{heard}」")
        elif sum(n for _, _, n in diff) >= 3 or sum(n for _, _, n in diff) / total > 0.08:
            big.append(f"{item['id']}  違いが大きい  {shown}")
        else:
            small.append(f"{item['id']}  {shown}")

    print(f"調べた {len(results)} 件: 違いが大きい・音がおかしい {len(big)}、"
          f"単語の要確認 {len(check)}、小さい違い {len(small)}")
    for title, rows in (("違いが大きい・音がおかしい", big), ("単語（1語は聞き違いが多い。耳で確かめる）", check),
                        ("小さい違い", small if a.all else [])):
        if rows:
            print(f"\n## {title}")
            print("\n".join(rows))
    if a.report:
        a.report.write_text(json.dumps(records, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
