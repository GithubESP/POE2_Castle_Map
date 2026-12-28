# POE2 城堡戰略地圖 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 GitHub Pages 上顯示位置忠於官方座標的 POE2 城堡戰略地圖，並持續記錄城堡易主。

**Architecture:** GitHub Actions 定時抓官方 API，寫入 `data/` 後部署 Pages。網頁是無打包的 ES modules，讀同站 JSON 畫成 SVG。

**Tech Stack:** HTML / CSS / SVG / 原生 JavaScript、Node 22（`node:test`）、GitHub Actions。無任何 npm 套件。

**Spec:** `docs/superpowers/specs/2026-12-28-poe2-castle-map-design.md`

## Global Constraints

- API：`https://web.poecdn.com/api/endgame-castles/Conquerors%20of%20Wraeclast`，聯盟名稱只寫成一個常數。
- 不加任何外部套件、CDN 或打包流程。
- 不得挪動城堡：X、Y 用同一縮放值。
- 不搬參考站的程式或素材。
- 介面文字用繁體中文；頁尾註明「本網站非 Grinding Gear Games 官方產品，亦未獲其背書」。
- 外部字串（帳號、陣營）只用 `textContent`，不用 `innerHTML`。
- 路徑一律用相對路徑（Pages 網址帶 repo 名稱子路徑）。

API 回應格式：

```json
{"meta":{"last_update":"2026-12-28T05:37:57Z"},
 "data":[{"index":0,"block_x":-2,"block_y":12,"captured":"2026-12-27T23:31:45Z","faction":"Karui",
          "account":"name#1234","relative_strength":0.991122,"commanders":41,
          "adjacent_castle_indices":[34,43],"flags":{"Destroyed":true}}]}
```

## Review Focus

1. API 回傳空陣列、HTML 或缺欄位：舊資料必須原封不動（Task 2 測試）。
2. 第一次執行、沒有舊資料：不可產生 100 筆假易主（Task 2 測試）。
3. 城堡無人佔領（`account`/`faction` 為 null）或出現新陣營：照樣顯示與統計，不當掉（Task 2、3 測試）。
4. 手機拖曳或雙指縮放放開時：不可誤開城堡詳情（Task 4 手動驗證）。
5. 帳號名稱含 `<img onerror=...>`：顯示成文字（Task 4 手動驗證）。

---

### Task 1: 確認 GitHub 抓得到 API

風險最高，先做。失敗就停止，回頭和使用者討論，不做後面的 Task。

**Files:**
- Create: `.github/workflows/update.yml`、`.gitignore`（內容 `_site/`）

- [ ] **Step 1: 寫探測用 workflow**

```yaml
name: update
on: workflow_dispatch
jobs:
  probe:
    runs-on: ubuntu-latest
    steps:
      - run: curl -fsS "https://web.poecdn.com/api/endgame-castles/Conquerors%20of%20Wraeclast" | head -c 300
```

- [ ] **Step 2: 建 repo 並 commit**

```bash
git init -b main
git add .github .gitignore docs
git commit -m "chore: probe castle API from GitHub Actions"
```

- [ ] **Step 3: 請使用者在 GitHub 建立公開的空 repo，取得網址後推上去**（本機沒有 `gh`）

```bash
git remote add origin <使用者給的網址>
git push -u origin main
```

- [ ] **Step 4: 請使用者到 Actions 頁手動執行 `update`**

Expected: 綠燈，log 開頭為 `{"data":[{"index":0,`

---

### Task 2: 抓取、驗證、記錄易主

**Files:**
- Create: `scripts/update.mjs`
- Test: `scripts/update.test.mjs`

**Interfaces:**
- Produces:
  - `validate(json) -> json`：`meta.last_update` 為字串、`data` 為非空陣列，每筆的 `index`、`block_x`、`block_y` 為有限數字且 `adjacent_castle_indices` 為陣列；否則 `throw`。`account`、`faction` 可為 null。
  - `diff(prevCastles | null, nextCastles) -> Event[]`：以 `index` 配對；`captured`、`faction`、`account` 任一不同就是一筆。`Event = {index, captured, from:{faction,account}, to:{faction,account}}`。
  - `data/current.json`：API 回應原樣。`data/history.json`：`Event[]`，舊到新。
- 直接執行 `node scripts/update.mjs` 時抓取並寫檔；被 import 時不執行。

- [ ] **Step 1: 寫失敗的測試**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, diff } from './update.mjs';

const c = (o) => ({ index: 0, block_x: 1, block_y: 2, captured: 't1', faction: 'Karui',
  account: 'a#1', adjacent_castle_indices: [], ...o });
const wrap = (data) => ({ meta: { last_update: 'x' }, data });

test('rejects bad payloads', () => {
  for (const bad of [null, '<html>', {}, wrap([]), wrap([c({ block_x: null })]),
    wrap([c({ adjacent_castle_indices: undefined })])])
    assert.throws(() => validate(bad));
});
test('accepts unowned castle', () => {
  assert.ok(validate(wrap([c({ account: null, faction: null })])));
});
test('first run records nothing', () => assert.deepEqual(diff(null, [c()]), []));
test('unchanged records nothing', () => assert.deepEqual(diff([c()], [c({ commanders: 9 })]), []));
test('owner change', () => {
  assert.deepEqual(diff([c()], [c({ captured: 't2', faction: 'Ezomyte', account: 'b#2' })]),
    [{ index: 0, captured: 't2', from: { faction: 'Karui', account: 'a#1' },
       to: { faction: 'Ezomyte', account: 'b#2' } }]);
});
test('same owner recapture between polls', () => {
  assert.equal(diff([c()], [c({ captured: 't2' })]).length, 1);
});
```

- [ ] **Step 2:** Run: `node --test`　Expected: FAIL（找不到 `update.mjs`）

- [ ] **Step 3: 在 `scripts/update.mjs` 實作**

用內建 `fetch`，逾時 30 秒，非 2xx 就 throw。先抓取並 `validate`，全部成功才寫檔；任何錯誤讓程序以非 0 結束。舊檔不存在時 `prev = null`；舊檔存在但壞掉要 throw，不可覆蓋歷史。

- [ ] **Step 4:** Run: `node --test`　Expected: 全部 PASS

- [ ] **Step 5:** Run: `node scripts/update.mjs`　Expected: 產生 `data/current.json`（100 筆）與 `data/history.json`（`[]`）

- [ ] **Step 6: Commit**

```bash
git add scripts data
git commit -m "feat: fetch castle data and record captures"
```

---

### Task 3: 地圖計算

**Files:**
- Create: `lib.js`（與畫面無關的計算）
- Test: `scripts/lib.test.mjs`

**Interfaces:**
- Produces:
  - `orient(x, y, {flipX, flipY, rotateDeg}) -> [x, y]`：先翻轉再繞原點旋轉。
  - `factionStats(castles) -> [{faction, castles, share, commanders}]`：依 `castles` 由多到少；`faction` 為 null 歸為 `'未佔領'`；`share` 為 0–1。
  - `zoomAt(view, factor, px, py) -> view`：`view = {x,y,w,h}`；`factor > 1` 放大；地圖座標 `(px,py)` 在畫面上位置不變；回傳新物件。

- [ ] **Step 1: 寫失敗的測試**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { orient, factionStats, zoomAt } from '../lib.js';

const none = { flipX: false, flipY: false, rotateDeg: 0 };
const close = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} != ${b}`));

test('orient', () => {
  close(orient(3, 4, none), [3, 4]);
  close(orient(3, 4, { ...none, flipY: true }), [3, -4]);
  close(orient(1, 0, { ...none, rotateDeg: 90 }), [0, 1]);
});
test('faction stats', () => {
  assert.deepEqual(factionStats([
    { faction: 'Karui', commanders: 5 }, { faction: 'Karui', commanders: 0 },
    { faction: 'New', commanders: 1 }, { faction: null, commanders: 0 }]), [
    { faction: 'Karui', castles: 2, share: 0.5, commanders: 5 },
    { faction: 'New', castles: 1, share: 0.25, commanders: 1 },
    { faction: '未佔領', castles: 1, share: 0.25, commanders: 0 }]);
});
test('zoomAt keeps anchor and does not mutate', () => {
  const v = Object.freeze({ x: 0, y: 0, w: 10, h: 10 });
  assert.deepEqual(zoomAt(v, 2, 10, 0), { x: 5, y: 0, w: 5, h: 5 });
});
```

- [ ] **Step 2:** Run: `node --test`　Expected: FAIL（找不到 `lib.js`）
- [ ] **Step 3: 在 `lib.js` 實作上述三個函式**；另新增 `package.json` 內容 `{"type":"module"}`。
- [ ] **Step 4:** Run: `node --test`　Expected: 全部 PASS
- [ ] **Step 5: Commit** `git add lib.js package.json scripts` / `feat: add map calculations`

---

### Task 4: 網頁

**Files:**
- Create: `index.html`、`style.css`、`app.js`

**Interfaces:**
- Consumes: `lib.js` 的三個函式；`data/current.json`。
- `app.js` 開頭：`const ORIENT = { flipX: false, flipY: false, rotateDeg: 0 };`（SVG 的 Y 軸朝下，即設計文件的預設方向）。

- [ ] **Step 1: 畫面**
  - SVG 圖層由下而上：領地色塊、相鄰路線（不同陣營的路線用醒目樣式）、城堡。座標＝`orient(block_x, block_y)`，不做任何避讓。
  - 陣營色：Karui 紅、Ezomyte 藍、Maraketh 黃，其他與未佔領灰。`flags.Destroyed` 的城堡用不同外觀。
  - 勢力面板：每陣營的城堡數、占比、指揮官總數；手機版不可蓋住整張地圖。
  - 顯示 `meta.last_update`（轉成瀏覽器當地時間）與頁尾聲明。
  - 抓取加 `cache: 'no-store'`，每 5 分鐘重抓且保留目前視角；失敗時畫面顯示「資料讀取失敗」。

- [ ] **Step 2: 互動**
  - 拖曳平移、滾輪與雙指縮放（Pointer Events、`touch-action: none`、用 `zoomAt`），「回到全圖」按鈕；螢幕座標用 `getScreenCTM().inverse()` 轉換。
  - 點城堡顯示：編號、陣營、城主帳號、佔領時間、指揮官數、相對強度（原值）、相鄰城堡。城堡可用鍵盤 Tab + Enter 開啟。
  - 指標移動超過 5px 或出現第二指，該次手勢不算點擊。

- [ ] **Step 3: 驗證**

Run: `python -m http.server 8000`，用瀏覽器開 `http://localhost:8000`（電腦寬度與 390px 手機寬度各一次）。
Expected：
  - 100 座城堡、201 條路線；console 無錯誤。
  - 面板城堡數加總 100，與 `current.json` 一致。
  - 拖曳與雙指縮放放開時不開詳情；單點會開。
  - 暫時把某個 `account` 改成 `<img src=x onerror=alert(1)>`：詳情顯示原字串、沒有彈窗。改回。
  - 暫時改掉 `current.json` 檔名：顯示「資料讀取失敗」。改回。

- [ ] **Step 4: Commit** `git add index.html style.css app.js` / `feat: add castle war map page`

---

### Task 5: 排程與部署

**Files:**
- Modify: `.github/workflows/update.yml`（整份取代）
- Create: `README.md`（網址、本機執行與測試指令、如何改 `ORIENT`、排程停用時如何重開）

- [ ] **Step 1: 改寫 workflow**
  - 觸發：`schedule: '*/5 * * * *'`、`push`（main）、`workflow_dispatch`。
  - `permissions`: `contents: write`、`pages: write`、`id-token: write`；`concurrency: { group: update, cancel-in-progress: false }`。
  - 單一 job，environment `github-pages`：`actions/checkout@v4` → `actions/setup-node@v4`（22）→ `node --test` → `node scripts/update.mjs` → `data/` 有變動才以 `github-actions[bot]` commit（`chore: update castle data`），`git pull --rebase` 後 push → 把 `index.html style.css app.js lib.js data` 複製到 `_site/` → `actions/upload-pages-artifact@v3` → `actions/deploy-pages@v4`。

- [ ] **Step 2: Commit 並 push** `git add .github README.md` / `ci: schedule data update and deploy pages`；push 前先 `git pull --rebase`。

- [ ] **Step 3: 請使用者到 repo 的 Settings → Pages，Source 選「GitHub Actions」，再手動執行一次 `update`**

Expected: workflow 綠燈，Pages 網址打開可看到地圖與最新的資料時間。

- [ ] **Step 4: 約 30 分鐘後檢查**

Expected: Actions 有排程觸發的執行紀錄（可能延遲），`data/` 有 bot 的 commit。
