# 英語ドリルの音を作る道具

`eigo/data/listen.json`（リスニング）・`words.json`（単語）・`final.json`（期末対策のうち `kind` が `listen` と `word` のもの）を読み、`eigo/audio/<id>-<中身の印8けた>.m4a`（48k・モノラル・AAC）と `eigo/data/audio.json` を作る。

## 要るもの

- Python 3.11 以上と `pip install kokoro-onnx==0.7.0 faster-whisper numpy`
- ffmpeg
- 音声モデル Kokoro の `kokoro.onnx` と `voices.bin`（kokoro-onnx の配布物。約350MB。リポジトリには入れない）。置いた場所を `--model-dir` か環境変数 `KOKORO_DIR` で渡す
- Kokoro のモデルは Apache 2.0

## 動かし方

```
export KOKORO_DIR=/モデルのフォルダ
python3 tools/eigo/make_audio.py      # 作る。同じ中身の音は作り直さない。途中で止まったら、もう一度動かすと続きから
python3 tools/eigo/check_audio.py     # 文字に起こして比べる（初回は whisper small.en を取りに行く）
```

- 試し：`--ids l001,w001 --out 別のフォルダ --list 別のフォルダ/audio.json`
- `--ids` なしで全部できたときだけ、使わなくなった音を消す
- check_audio.py は「違いが大きい・音がおかしい」と「単語の要確認」を出す。`--all` で小さい違いも、`--report 起こした結果.json` で全部を残す。1語の音は聞き違いが多いので、要確認は耳で確かめる。読みの間違い（read の過去形など）は文字起こしでは見つからない

## 音の記号

espeak の記号は、そのまま渡さず `phonemes.py` で Kokoro が学んだ形（misaki の米国英語。置き換えの表は misaki・Apache 2.0 から）にする。readings.json の音素もこの形で書く。

espeak の読みそのものが違う語（scissors・husband・has・Hakone・Kyoto など）は、`phonemes.py` の `FIXED` で語ごとに替える。新しい地名・人名を足したら、`make_audio.py` を動かす前に音素を見る（文字起こしは、違う読みでも前後の語から正しく書いてしまう）。

## 声と音

M（男）＝am_michael、F（女）＝af_heart、N（読み手・問い）＝af_bella。単語は af_heart で、前に「Here is the next word.」を読ませて間で切り、語だけを残す（語だけを読ませると出だしが崩れやすい）。速さは0.9。声のある所の大きさを -20dB にそろえる。設定は make_audio.py の頭にある。間・音量・符号化などの作り方を変えたら `TOOL_VERSION` を上げる（全部作り直しになる）。

## 問題を直したとき

1. 問題の JSON を直す
2. `make_audio.py` を動かす（直した問題だけ作り直す）
3. 終わりに「読みの確認が要る文」が出たら（read, live, use, used, close などを含む新しい文）、出た音素を見て `readings.json` の `sentences` に足す
4. `check_audio.py --ids 直したid` で確かめる

## 読みの直し方（readings.json）

- 鍵は読む文そのもの（単語は、例文の `___` に語を入れた文）。文が変わると鍵が合わなくなり、「確認が要る」に戻る
- 値は `[["今の音素","正しい音素"]]`。正しければ `[]`。n 番目だけ直すときは `["前","後",n]`
  - 例：過去形の read は `["ɹˈid","ɹˈɛd"]`
- `always` は、その言葉を含む文すべてに当てる直し
- `lines` は聞き取りにくい文の速さの上書き。鍵は読む文、値は `{"speed":0.95}`
- `words` は聞き取りにくい単語の上書き。鍵は同じ（例文に語を入れた文）。値は `{"voice":"af_bella","carrier":"前置きの文","speed":0.85}` のうち要るものだけ
- つづりを変えて読ませれば済むもの（数字・時刻・Mr. など）は、問題の JSON の `say` に書く
- 音素だけ見たいとき：`make_audio.py --readings`（モデル無しで動く）
