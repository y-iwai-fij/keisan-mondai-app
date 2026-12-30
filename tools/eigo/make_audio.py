#!/usr/bin/env python3
"""英語ドリルの音を Kokoro（手元の音声モデル）で作る。使い方は README.md。"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from multiprocessing import Pool
from pathlib import Path

import numpy as np

from phonemes import phonemize

# 音の作り方（間・音量・符号化など）を変えたら上げる。全部の音が作り直しになる
TOOL_VERSION = "2"

VOICES = {"M": "am_michael", "F": "af_heart", "N": "af_bella"}  # 問いは N（読み手）
READER = "N"
WORD_VOICE = "F"
# 語だけを読ませると出だしが崩れやすい（chair が share など）。前に一文を読ませ、間で切って語だけ残す
CARRIER = "Here is the next word."
SPEED = 0.9
LANG = "en-us"
BITRATE = "48k"

HEAD = 0.15         # 頭の無音（秒）
TAIL = 0.30         # 尻の無音
GAP_SAME = 0.45     # 同じ人の文と文の間
GAP_TURN = 0.60     # 話し手が替わる間
GAP_QUESTION = 1.20  # 本文から問いまで

TARGET_RMS = 0.10   # -20 dBFS（声のある所の平均）
KNEE, CEIL = 0.70, 0.89  # ここより大きい山は丸める（音割れ止め）

# つづりが同じで読みが2つありうる語。これを含む文は readings.json で1度確かめる
RISKY = set("read live lives close use used wind winds tear tears lead bow row record records "
            "present presents object minute second excuse".split())

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent


def load_readings(path=HERE / "readings.json"):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def words_of(text):
    return re.findall(r"[a-z']+", text.lower())


def build_items(data_dir, readings):
    """問題の一覧から、作る音の設計（何を・だれの声で・どの間で）を作る。"""
    data_dir = Path(data_dir)
    listen = json.loads((data_dir / "listen.json").read_text(encoding="utf-8"))
    words = json.loads((data_dir / "words.json").read_text(encoding="utf-8"))
    # 期末対策（final.json）のうち、リスニングと単語は同じ作り方で音にする
    final_path = data_dir / "final.json"
    final = json.loads(final_path.read_text(encoding="utf-8")) if final_path.exists() else []
    listen = listen + [q for q in final if q.get("kind") == "listen"]
    words = words + [q for q in final if q.get("kind") == "word"]
    voices = readings.get("words", {})  # 聞き取りにくい単語の声・前置き・速さの上書き
    lines = readings.get("lines", {})  # 聞き取りにくい文の速さの上書き（声は話し手のまま）
    fixes, always = readings["sentences"], readings["always"]
    items, unchecked = [], []

    def segment(item_id, voice, spoken, context, gap):
        """spoken は読む文、context は読みを決める文（単語では例文）。"""
        hit = [a for a in always if a["text"].lower() in spoken.lower()]
        covered = {w for a in hit for w in words_of(a["text"])}
        if context not in fixes and RISKY.intersection(words_of(spoken)) - covered:
            unchecked.append((item_id, context))
        rep = fixes.get(context, []) + [[a["from"], a["to"]] for a in hit]
        return {"voice": VOICES[voice], "text": spoken, "rep": rep, "gap": gap, **lines.get(spoken, {})}

    for q in listen:
        segs, prev = [], None
        for line in q["script"]:
            text = line.get("say") or line["en"]
            gap = 0 if prev is None else (GAP_SAME if prev == line["sp"] else GAP_TURN)
            segs.append(segment(q["id"], line["sp"], text, text, gap))
            prev = line["sp"]
        if "q" in q:
            text = q["q"].get("say") or q["q"]["en"]
            segs.append(segment(q["id"], READER, text, text, GAP_QUESTION))
        items.append({"id": q["id"], "segs": segs})

    for w in words:
        word = w.get("say") or w["en"]
        context = w["s"].replace("___", w["en"])
        # 文末の「.」を付けると、語尾が下がる言い切りの読みになる
        seg = segment(w["id"], WORD_VOICE, word + ".", context, 0)
        seg["carrier"] = CARRIER
        for key, value in voices.get(context, {}).items():
            seg[key] = value
        items.append({"id": w["id"], "word": True, "segs": [seg]})

    ids = [i["id"] for i in items]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup:
        sys.exit(f"id が重なっている: {sorted(dup)}")
    bad = [i for i in ids if not re.fullmatch(r"[a-z]\d{3,}", i)]
    if bad:
        sys.exit(f"id の形がおかしい: {bad}")
    return items, unchecked


def file_name(item):
    # 音の記号も印に入れる（記号の作り方を直したら、変わった音だけ作り直す）
    sounds = [[phonemize(s["text"]), phonemize(s["carrier"]) if "carrier" in s else ""] for s in item["segs"]]
    src = json.dumps([TOOL_VERSION, SPEED, LANG, BITRATE, item["segs"], sounds], ensure_ascii=False, sort_keys=True)
    return f'{item["id"]}-{hashlib.sha1(src.encode("utf-8")).hexdigest()[:8]}.m4a'


def apply_readings(phonemes, rep, text):
    """音素の一部を置き換える。[前, 後] は全部、[前, 後, n] は n 番目だけ。"""
    for r in rep:
        old, new = r[0], r[1]
        parts = phonemes.split(old)
        if len(parts) == 1:
            raise ValueError(f"読みの直し {old} が見つからない: {text} → {phonemes}")
        if len(r) > 2:
            n = r[2]
            if not 1 <= n < len(parts):
                raise ValueError(f"読みの直し {old} の {n} 番目が無い: {text}")
            phonemes = old.join(parts[:n]) + new + old.join(parts[n:])
        else:
            phonemes = new.join(parts)
    return phonemes


# ---- ここから下は各プロセスで動く ----
_kokoro = None


def init_worker(model_dir, threads):
    global _kokoro
    import onnxruntime as rt
    from kokoro_onnx import Kokoro
    opt = rt.SessionOptions()
    opt.intra_op_num_threads = threads
    opt.inter_op_num_threads = 1
    sess = rt.InferenceSession(os.path.join(model_dir, "kokoro.onnx"), sess_options=opt,
                               providers=["CPUExecutionProvider"])
    _kokoro = Kokoro.from_session(sess, os.path.join(model_dir, "voices.bin"))


def level(audio, sr):
    """声のある所の大きさをそろえ、大きい山は丸める。"""
    n = sr // 50
    frames = audio[: len(audio) // n * n].reshape(-1, n)
    rms = np.sqrt((frames ** 2).mean(axis=1))
    voiced = rms[rms > max(rms.max() * 0.1, 1e-4)]
    if not len(voiced):
        raise ValueError("音が出ていない")
    audio = audio * (TARGET_RMS / np.sqrt((voiced ** 2).mean()))
    over = np.abs(audio) > KNEE
    span = CEIL - KNEE
    audio[over] = np.sign(audio[over]) * (KNEE + span * np.tanh((np.abs(audio[over]) - KNEE) / span))
    fade = sr // 200  # 切れ目の「プツッ」を消す 5ms
    ramp = np.linspace(0, 1, fade, dtype=audio.dtype)
    audio[:fade] *= ramp
    audio[-fade:] *= ramp[::-1]
    return audio


def cut_carrier(audio, sr):
    """最後の 0.12 秒以上の間より後ろ（＝読ませたい語）を取り出す。"""
    n = sr // 100
    rms = np.sqrt((audio[: len(audio) // n * n].reshape(-1, n) ** 2).mean(axis=1))
    quiet = rms < rms.max() * 0.02
    loud = np.flatnonzero(~quiet)
    cut, i = None, loud[0]
    while i < loud[-1]:
        j = i
        while quiet[j]:
            j += 1
        if j - i >= 12:
            # 弱い出だし（f・s・h）を落とさないよう、声が大きくなる 0.1 秒前から残す
            cut = j - min(j - i - 3, 10)
        i = max(j, i + 1)
    if cut is None:
        raise ValueError("前置きとの間が見つからない")
    return audio[cut * n:]


def make_one(job):
    item, out = job
    try:
        parts, sr = [], 24000
        vocab = _kokoro.tokenizer.vocab
        for i, s in enumerate(item["segs"]):
            ph = apply_readings(phonemize(s["text"], vocab), s["rep"], s["text"])
            if "carrier" in s:
                ph = phonemize(s["carrier"], vocab) + " " + ph
            audio, sr = _kokoro.create(ph, voice=s["voice"], speed=s.get("speed", SPEED),
                                      is_phonemes=True)
            if "carrier" in s:
                audio = cut_carrier(audio, sr)
            gap = HEAD if i == 0 else s["gap"]
            parts += [np.zeros(int(sr * gap), np.float32), level(audio.astype(np.float32), sr)]
        parts.append(np.zeros(int(sr * TAIL), np.float32))
        pcm = np.concatenate(parts).astype("<f4").tobytes()
        tmp = out + ".part"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(sr), "-ac", "1",
                        "-i", "pipe:0", "-c:a", "aac", "-b:a", BITRATE, "-movflags", "+faststart",
                        "-f", "mp4", tmp], input=pcm, check=True)
        os.replace(tmp, out)  # 途中で止まっても、書きかけは本物の名前にならない
        return item["id"], None
    except Exception as e:  # 1件の失敗で全部を止めない
        return item["id"], f"{type(e).__name__}: {e}"


def show_readings(items, unchecked):
    """読みの確認が要る文を、音素つきで出す。"""
    if not unchecked:
        print("読みの確認が要る文: なし")
        return
    print(f"読みの確認が要る文（readings.json に無い）: {len(unchecked)} 件")
    for item_id, text in unchecked:
        print(f"  {item_id}  {text}\n        {phonemize(text)}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model-dir", default=os.environ.get("KOKORO_DIR"),
                    help="kokoro.onnx と voices.bin があるフォルダ（環境変数 KOKORO_DIR でもよい）")
    ap.add_argument("--data", default=ROOT / "eigo/data", type=Path)
    ap.add_argument("--out", default=ROOT / "eigo/audio", type=Path)
    ap.add_argument("--list", dest="list_path", type=Path, help="audio.json の場所（初めは --data の中）")
    ap.add_argument("--ids", help="試し用。この id だけ作る（カンマ区切り）。音と一覧を消さない")
    ap.add_argument("--workers", type=int, default=os.cpu_count() or 1)
    ap.add_argument("--readings", action="store_true", help="音を作らず、読みの確認が要る文だけ出す")
    a = ap.parse_args()
    list_path = a.list_path or a.data / "audio.json"

    items, unchecked = build_items(a.data, load_readings())
    if a.ids:
        want = set(a.ids.split(","))
        missing = want - {i["id"] for i in items}
        if missing:
            sys.exit(f"無い id: {sorted(missing)}")
        items = [i for i in items if i["id"] in want]
        unchecked = [u for u in unchecked if u[0] in want]
    if a.readings:
        show_readings(items, unchecked)
        return
    if not a.model_dir:
        sys.exit("--model-dir か環境変数 KOKORO_DIR を指定する")

    a.out.mkdir(parents=True, exist_ok=True)
    names = {i["id"]: file_name(i) for i in items}
    jobs = [(i, str(a.out / names[i["id"]])) for i in items if not (a.out / names[i["id"]]).exists()]
    print(f"全部 {len(items)} 件、作る {len(jobs)} 件（残りは作ってある）")

    failed, t0 = [], time.time()
    if jobs:
        workers = max(1, min(a.workers, len(jobs)))
        threads = max(1, (os.cpu_count() or 1) // workers)
        with Pool(workers, initializer=init_worker, initargs=(a.model_dir, threads)) as pool:
            for n, (item_id, err) in enumerate(pool.imap_unordered(make_one, jobs), 1):
                if err:
                    failed.append((item_id, err))
                    print(f"  失敗 {item_id}: {err}", file=sys.stderr)
                if n % 50 == 0 or n == len(jobs):
                    print(f"  {n}/{len(jobs)}  {time.time() - t0:.0f} 秒", flush=True)

    # 一覧には、実際にある音だけを書く
    listing = {k: v for k, v in names.items() if (a.out / v).exists()}
    if a.ids and list_path.exists():
        listing = {**json.loads(list_path.read_text(encoding="utf-8")), **listing}
    tmp = list_path.with_suffix(".part")
    tmp.write_text(json.dumps(dict(sorted(listing.items())), ensure_ascii=False, indent=0) + "\n",
                   encoding="utf-8")
    os.replace(tmp, list_path)

    removed = 0
    if not a.ids and not failed:
        keep = set(listing.values())
        for f in a.out.iterdir():
            if re.fullmatch(r"[a-z]\d{3,}-[0-9a-f]{8}\.m4a(\.part)?", f.name) and f.name not in keep:
                f.unlink()
                removed += 1
    size = sum((a.out / v).stat().st_size for v in names.values() if (a.out / v).exists())
    print(f"できた: 一覧 {len(listing)} 件、大きさ {size / 1e6:.1f} MB、消した古い音 {removed} 件、"
          f"{time.time() - t0:.0f} 秒")
    show_readings(items, unchecked)
    if failed:
        sys.exit(f"失敗 {len(failed)} 件。直してもう一度動かす（できた分は作り直さない）")


if __name__ == "__main__":
    main()
