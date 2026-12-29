# POE2 城堡戰略地圖

網址：https://githubesp.github.io/POE2_Castle_Map/

Cloudflare Worker 每 5 分鐘觸發 GitHub Actions 抓官方 API，城堡資料有變才寫入 `data/`，再部署到 GitHub Pages。
workflow 內的 `schedule` 只是備援（GitHub 常延遲好幾小時）。
`data/history.json` 記錄城堡易主。

## 即時資料

網頁透過 Cloudflare Worker（`worker/worker.js`）抓官方 API；Worker 掛掉時退回 `data/current.json`。
Worker 只允許 `https://githubesp.github.io` 跨網域，所以本機開發看到的是 `data/` 裡的資料。
改了 `worker.js` 要到 Cloudflare 後台重新貼上部署。

## 定時觸發

1. GitHub 建 fine-grained token：只選本 repo，權限只給 Actions: Read and write。
2. Cloudflare Worker → Settings → Variables and Secrets，新增 Secret `GITHUB_TOKEN`。
3. Cloudflare Worker → Settings → Trigger Events，新增 Cron Trigger `*/5 * * * *`。

token 到期後要重建並更新 Secret。token 只放在 Cloudflare，不要寫進 repo。

## 本機執行

    node scripts/update.mjs      # 抓最新資料
    node --test                  # 測試
    python -m http.server 8000   # 開 http://localhost:8000

排程會一直往 repo commit 資料，本機要 push 前先 `git pull --rebase`。

## 校正地圖方向

`app.js` 開頭的 `ORIENT`（`flipX`、`flipY`、`rotateDeg`），依遊戲截圖設成上下翻轉再轉 -45 度。
官方只給整數格座標，單一畫面內的相對距離仍可能和遊戲有落差。

## 排程停了

公開 repo 60 天沒有活動，GitHub 會停用排程。到 Actions → update → Enable workflow。

---
本專案非 Grinding Gear Games 官方產品，亦未獲其背書。
