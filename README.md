# 計算ドリル（iPad 用）

連立方程式・1次関数・角度の自動生成ドリルを**1つのアプリ**にまとめたものです。
iPad のホーム画面のアイコンは1つ。開くとメニューが出て、ドリルを選びます。各ドリルの左上の「‹ メニュー」で戻ります。
GitHub Pages で公開しています：`https://y-iwai-fij.github.io/keisan-mondai-app/`

## ファイル構成

| パス | 役割 |
|---|---|
| `index.html` | メニュー（ドリルの一覧。ドリルを足すときはここに1行足す） |
| `sw.js` | Service Worker（アプリで1つ）。メニューと全ドリルをオフライン用に保存する |
| `manifest.webmanifest` | ホーム画面追加時の設定（名前「計算ドリル」・全画面表示。`start_url` と `scope` はルート） |
| `icon-180.png` / `icon-512.png` | アプリアイコン |
| `renritsu/` | 連立方程式ドリル（`index.html`・`README.md`） |
| `ichiji/` | 1次関数ドリル（`index.html`・`README.md`・`sw.js`） |
| `kakudo/` | 角度ドリル（`index.html`・`README.md`・`sw.js`） |

`ichiji/sw.js`・`kakudo/sw.js` は、以前フォルダごとに登録していた古い Service Worker を iPad から外すためだけのファイルです（消さない）。

## 1. 公開・更新の手順

リポジトリは `keisan-mondai-app`（Public）。`main` に push すれば GitHub Pages に反映されます（1〜2分）。
初めて公開するときだけ：Settings → Pages → Source: **Deploy from a branch**、Branch: **main** / **/(root)** → Save。

**どれかのドリルやメニューを直したら、`sw.js` の `var CACHE = 'keisan-drill-v3';` の版番号を上げます**（例: `keisan-drill-v4`）。
上げないと iPad に古い版が残ることがあります。iPad ではアプリを開き直すと、次の起動までに新しい版に入れ替わります。

## 2. iPad でアプリとして使えるようにする（1回だけ）

1. iPad の **Safari** で `https://y-iwai-fij.github.io/keisan-mondai-app/` を開く（**最初の1回はネットにつないで開く**。Service Worker がメニューと全ドリルのファイルを保存して、あとでオフラインでも動くようになります）
2. **共有ボタン**（□に↑）→ **「ホーム画面に追加」**
3. 以後、ホーム画面のアイコンから全画面で起動します。メニュー → ドリル → メニューの行き来も、全画面のままです

すでにホーム画面にある連立ドリルのアイコンは、そのまま開くとメニューが出ます（追加し直す必要はありません。アイコンの名前と絵は前のままです）。
1次関数・角度を別のアイコンでホーム画面に入れていたら、そのアイコンは消してかまいません（そこから開いて「‹ メニュー」を押すと、メニューが小さな窓で開きます）。

## 3. ドリルを足すとき

1. フォルダを足す（例 `bunsu/`）。中に `index.html`（1ファイル完結）を置く。
   - `<head>` に `<link rel="manifest" href="../manifest.webmanifest">` と `<link rel="apple-touch-icon" href="../icon-180.png">`
   - ヘッダーに戻るボタン `<a class="btn btn-g menu-back" href="../">‹ メニュー</a>`（既存のドリルのヘッダーを見本にする）
   - Service Worker は `../sw.js` を登録する（既存のドリルの末尾の登録部分を写す）
2. ルートの `index.html` の `DRILLS` に1行足す（`dir`・`name`・`color`・`key`・`desc`。`key` はそのドリルが進捗を保存する localStorage のキー）
3. ルートの `sw.js` の `ASSETS` に `./<フォルダ>/` と `./<フォルダ>/index.html` を足し、`CACHE` の版番号を上げる
4. `main` に push

## 進捗について

進捗（レベル・直近成績）は iPad の中（localStorage）に、ドリルごとのキー（`renritsu-drill-v1`・`ichiji-drill-v1`・`kakudo-drill-v1` など）で保存されます。
アプリが全部同じオリジン（`y-iwai-fij.github.io`）なので、連立の進捗はフォルダを移しても残ります。1次関数・角度を別のアイコンでホーム画面に入れて使っていた場合、その進捗はそのアイコン側に保存されていて、メニューのアイコンからは見えないことがあります。メニューには各ドリルの今のレベルが出ます。

各ドリルの仕様は、それぞれのフォルダの `README.md`（[`renritsu/`](renritsu/README.md)・[`ichiji/`](ichiji/README.md)・[`kakudo/`](kakudo/README.md)）。
