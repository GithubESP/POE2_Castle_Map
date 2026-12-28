# POE2 城堡戰略地圖

網址：https://githubesp.github.io/POE2_Castle_Map/

GitHub Actions 每 5 分鐘（可能延遲）抓官方 API，寫入 `data/` 後部署到 GitHub Pages。
`data/history.json` 記錄城堡易主。

## 即時資料

網頁透過 Cloudflare Worker（`worker/worker.js`）抓官方 API；Worker 掛掉時退回 `data/current.json`。
Worker 只允許 `https://githubesp.github.io` 跨網域，所以本機開發看到的是 `data/` 裡的資料。
改了 `worker.js` 要到 Cloudflare 後台重新貼上部署。

## 本機執行

    node scripts/update.mjs      # 抓最新資料
    node --test                  # 測試
    python -m http.server 8000   # 開 http://localhost:8000

排程會一直往 repo commit 資料，本機要 push 前先 `git pull --rebase`。

## 校正地圖方向

改 `app.js` 開頭的 `ORIENT`（`flipX`、`flipY`、`rotateDeg`）。

## 排程停了

公開 repo 60 天沒有活動，GitHub 會停用排程。到 Actions → update → Enable workflow。

---
本專案非 Grinding Gear Games 官方產品，亦未獲其背書。
