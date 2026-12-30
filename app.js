import { orient, factionStats, zoomAt, recentCaptures, attackArrows, validate } from './lib.js';
import { NAMES, castleTitle } from './names.js';

// 座標方向：拿到遊戲截圖後在這裡校正（SVG 的 Y 軸朝下）
// 依三張遊戲截圖校正：上下翻轉再轉 -45 度。格座標很粗，實際遊戲位置在格內有偏差
const ORIENT = { flipX: false, flipY: true, rotateDeg: -45 };
// 起點不在官方資料裡；(0,0) 是暫定位置，不對就改這裡
const START = { x: 0, y: 0, name: '高地神塔' };
const COLORS = { Karui: '#3f9e55', Ezomyte: '#3f74c9', Maraketh: '#c99a2e' };
// Cloudflare Worker 轉接官方 API（程式在 worker/worker.js）
const LIVE_URL = 'https://poe2-castle.wraeclast-map.workers.dev/';
const REFRESH_MS = 5 * 60 * 1000;
const PAD = 2;
const RECENT = 10;
const LABEL_PX = 12;

const $ = id => document.getElementById(id);
const map = $('map');
const color = faction => Object.hasOwn(COLORS, faction) ? COLORS[faction] : '#777';
const factionName = c => c.faction ?? '未佔領';

let castles = new Map(), recent = [], selected = null, view = null, home = null, showNames = false;

function svg(tag, attrs, parent) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent?.append(el);
  return el;
}

function setView(next) {
  view = next;
  map.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  sizeLabels();
}

// 帳號標籤盡量維持固定的螢幕字級；上限避免全圖時蓋住整片地圖
function sizeLabels() {
  const perUnit = Math.min(map.clientWidth / view.w, map.clientHeight / view.h);
  if (perUnit > 0) map.style.setProperty('--label', `${Math.min(0.8, LABEL_PX / perUnit)}px`);
  spreadLabels();
}

// 重疊的標籤往下挪，較新的（DOM 後面的）優先留在原位
function spreadLabels() {
  if (showNames) return; // 名稱要固定在自己的城堡下方，挪開會認錯座
  const placed = [];
  for (const label of [...map.querySelectorAll('.labels text')].reverse()) {
    label.setAttribute('y', label.dataset.y);
    let box = label.getBBox(), hit;
    while ((hit = placed.find(p => box.x < p.x + p.width && p.x < box.x + box.width
      && box.y < p.y + p.height && p.y < box.y + box.height))) {
      label.setAttribute('y', Number(label.getAttribute('y')) + hit.y + hit.height - box.y + 0.01);
      box = label.getBBox();
    }
    placed.push(box);
  }
}

// 陣營圖示：藍水滴、綠葉子、黃太陽，其他為圓形。回傳數字的垂直位置
function drawIcon(faction, g) {
  const shine = (cx, cy) => svg('ellipse', { class: 'shine', cx, cy, rx: 0.07, ry: 0.11, transform: `rotate(35 ${cx} ${cy})` }, g);
  if (faction === 'Ezomyte') {
    svg('path', { class: 'dot', d: 'M0,-.6 C.12,-.4 .45,-.14 .45,.12 A.45,.45 0 1 1 -.45,.12 C-.45,-.14 -.12,-.4 0,-.6Z' }, g);
    shine(-0.24, 0);
    return 0.12;
  }
  if (faction === 'Karui') {
    svg('path', { class: 'stem', d: 'M-.36,.36 Q-.46,.5 -.56,.52' }, g);
    svg('path', { class: 'dot', d: 'M-.4,.4 C-.66,-.14 -.22,-.56 .52,-.52 C.56,.22 .14,.66 -.4,.4Z' }, g);
    shine(-0.22, -0.18);
    return 0;
  }
  if (faction === 'Maraketh') {
    for (let angle = 0; angle < 360; angle += 45) {
      svg('path', { class: 'dot ray', d: 'M-.14,-.44 L0,-.66 L.14,-.44Z', transform: `rotate(${angle})` }, g);
    }
  }
  svg('circle', { class: 'dot', r: faction === 'Maraketh' ? 0.38 : 0.42 }, g);
  shine(-0.2, -0.18);
  return 0;
}

// 被摧毀：卡通核彈，尾翼保留陣營色。回傳數字的垂直位置
function drawNuke(g) {
  svg('path', { class: 'fin', d: 'M-.16,-.36 L-.4,-.68 Q0,-.54 .4,-.68 L.16,-.36Z' }, g);
  svg('path', { class: 'dot bomb', d: 'M0,-.46 C.34,-.46 .46,-.18 .46,.08 C.46,.42 .24,.62 0,.62 C-.24,.62 -.46,.42 -.46,.08 C-.46,-.18 -.34,-.46 0,-.46Z' }, g);
  svg('circle', { class: 'badge', cy: -0.17, r: 0.19 }, g);
  for (const angle of [0, 120, 240]) {
    svg('path', { class: 'blade', d: 'M0,0 L-.08,-.15 A.17,.17 0 0 1 .08,-.15Z', transform: `translate(0 -.17) rotate(${angle})` }, g);
  }
  svg('circle', { class: 'blade', cy: -0.17, r: 0.04 }, g);
  svg('ellipse', { class: 'shine', cx: -0.28, cy: 0.02, rx: 0.06, ry: 0.12, transform: 'rotate(20 -.28 .02)' }, g);
  return 0.27;
}

// 起點：紅色階梯神塔
function drawStart([x, y]) {
  const g = svg('g', { class: 'start', transform: `translate(${x} ${y})` }, map);
  svg('title', {}, g).textContent = START.name;
  svg('path', { d: 'M-.75,.55 V.25 H-.52 V-.08 H-.3 V-.42 H-.12 V-.7 H.12 V-.42 H.3 V-.08 H.52 V.25 H.75 V.55Z' }, g);
  svg('path', { class: 'door', d: 'M-.13,.55 V.3 A.13,.13 0 0 1 .13,.3 V.55Z' }, g);
}

// 虛線往目標流動，箭頭停在目標城堡邊緣
function drawArrow([x1, y1], [x2, y2], stroke, parent) {
  const length = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / length, uy = (y2 - y1) / length;
  const along = (d, side = 0) => [x1 + ux * d - uy * side, y1 + uy * d + ux * side];
  const tip = length - 0.5, base = tip - 0.35;
  const [ax, ay] = along(0.45), [bx, by] = along(Math.max(0.45, base));
  const g = svg('g', {}, parent);
  g.style.setProperty('--c', stroke);
  svg('line', { x1: ax, y1: ay, x2: bx, y2: by }, g);
  svg('polygon', { points: [along(tip), along(base, 0.22), along(base, -0.22)].join(' ') }, g);
}

function drawMap() {
  const at = new Map([...castles.values()].map(c => [c.index, orient(c.block_x, c.block_y, ORIENT)]));
  const focused = document.activeElement?.dataset?.index;
  map.replaceChildren();

  const roads = svg('g', {}, map);
  for (const c of castles.values()) {
    for (const i of c.adjacent_castle_indices) {
      if (i <= c.index || !castles.has(i)) continue;
      const [x1, y1] = at.get(c.index), [x2, y2] = at.get(i);
      const front = c.faction && castles.get(i).faction && c.faction !== castles.get(i).faction;
      svg('line', { class: front ? 'road front' : 'road', x1, y1, x2, y2 }, roads);
    }
  }

  const arrows = svg('g', { class: 'arrows' }, map);
  for (const a of attackArrows([...castles.values()])) drawArrow(at.get(a.from), at.get(a.to), color(a.faction), arrows);

  for (const c of castles.values()) {
    const [x, y] = at.get(c.index);
    const destroyed = c.flags?.Destroyed ? ' destroyed' : '';
    const g = svg('g', {
      class: `castle${destroyed}${c.index === selected ? ' selected' : ''}`,
      transform: `translate(${x} ${y})`, tabindex: 0, role: 'button',
      'aria-label': `城堡 ${castleTitle(c.index)}，${factionName(c)}`, 'data-index': c.index,
    }, map);
    g.style.setProperty('--c', color(c.faction));
    svg('title', {}, g).textContent = castleTitle(c.index); // 滑鼠停留顯示名稱
    svg('circle', { class: 'hit', r: 0.5 }, g);
    if (c.flags?.UnderAttack) svg('circle', { class: 'siege', r: 0.68 }, g);
    const textY = c.flags?.Destroyed ? drawNuke(g) : drawIcon(c.faction, g);
    if (!showNames) svg('text', { y: textY }, g).textContent = c.index;
    g.addEventListener('click', () => select(c.index));
    g.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      select(c.index);
    });
  }
  // 核彈移到最上層，尾翼才不會被鄰近城堡蓋住
  map.append(...map.querySelectorAll('.castle.destroyed'));
  const start = orient(START.x, START.y, ORIENT);
  drawStart(start);
  // 最後畫，蓋在城堡上面；最新的排在最上層
  const labels = svg('g', { class: 'labels' }, map);
  // 名稱模式：只標中文名（分兩行比較不會互相蓋住），不標編號和城主
  for (const c of showNames ? castles.values() : []) {
    if (!NAMES[c.index]) continue;
    const [x, y] = at.get(c.index);
    const label = svg('text', { x, y: y + 0.62, 'data-y': y + 0.62 }, labels);
    NAMES[c.index].split(' ').forEach((line, i) => svg('tspan', { x, dy: i ? '1.1em' : 0 }, label).textContent = line);
  }
  // 同一座城可能有佔領和叛變兩筆，地圖只標最新的
  for (const r of showNames ? [] : recent.filter((r, i) => recent.findIndex(o => o.index === r.index) === i).reverse()) {
    const [x, y] = at.get(r.index);
    svg('text', { x, y: y + 0.62, 'data-y': y + 0.62 }, labels).textContent = `${r.index}-${r.account}`;
  }
  const startY = start[1] + 0.62;
  svg('text', { x: start[0], y: startY, 'data-y': startY }, labels).textContent = START.name;
  if (view) sizeLabels();
  map.classList.toggle('names', showNames);
  if (focused !== undefined) map.querySelector(`[data-index="${focused}"]`)?.focus();

  if (!home) {
    const points = [...at.values(), start];
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const x = Math.min(...xs) - PAD, y = Math.min(...ys) - PAD;
    home = { x, y, w: Math.max(...xs) + PAD - x, h: Math.max(...ys) + PAD - y };
    setView(home);
  }
}

function drawStats() {
  $('stats').replaceChildren(...factionStats([...castles.values()]).map(s => {
    const row = document.createElement('tr');
    for (const v of [s.faction, s.castles, `${Math.round(s.share * 100)}%`, s.commanders]) {
      row.insertCell().textContent = v;
    }
    row.style.setProperty('--c', color(s.faction));
    return row;
  }));
}

function drawDetail() {
  const c = castles.get(selected);
  $('detail').hidden = !c;
  if (!c) return;
  $('title').textContent = `城堡 ${castleTitle(c.index)}${c.flags?.Destroyed ? '（已摧毀）' : ''}`;
  const rows = [
    ['陣營', factionName(c)],
    ['城主', c.account ?? '—'],
    ['佔領時間', c.captured ? new Date(c.captured).toLocaleString('zh-TW') : '—'],
    ['指揮官', c.commanders ?? '—'],
    ['相對強度', c.relative_strength ?? '—'],
    ['相鄰城堡', c.adjacent_castle_indices.join('、')],
  ];
  $('fields').replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    return [dt, dd];
  }));
}

function item(index, faction, ...content) {
  const li = document.createElement('li'), button = document.createElement('button');
  button.append(...content);
  button.style.setProperty('--c', color(faction));
  button.addEventListener('click', () => focusOn(index));
  li.append(button);
  return li;
}

function drawLists() {
  const attacked = [...castles.values()].filter(c => c.flags?.UnderAttack);
  $('attacks').replaceChildren(...attacked.map(c =>
    item(c.index, c.faction, `城堡 ${castleTitle(c.index)}　`, owner(c.account ?? '—', c.faction))));
  $('noattack').hidden = attacked.length > 0;
  $('recent').replaceChildren(...recent.map(r => {
    const time = new Date(r.captured).toLocaleString('zh-TW',
      { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const owners = span('owners', '');
    owners.append(owner(r.account, r.faction), r.defected ? span('arrow betray', '叛變') : span('arrow', '→'),
      r.from ? owner(r.from.account ?? '未佔領', r.from.faction, 'lost') : span('unknown', '原城主未記錄'));
    return item(r.index, r.faction, span('when', `${time}　城堡 ${castleTitle(r.index)}`), owners);
  }));
}

function span(className, text) {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
}

// 帳號太長會被截掉，滑鼠停留可看全名
function owner(account, faction, extra = '') {
  const el = span(`owner ${extra}`, account);
  el.title = account;
  el.style.setProperty('--c', color(faction));
  return el;
}

function focusOn(index) {
  const c = castles.get(index);
  if (!c) return;
  const [x, y] = orient(c.block_x, c.block_y, ORIENT);
  const w = home.w / 3, h = home.h / 3;
  setView({ x: x - w / 2, y: y - h / 2, w, h });
  select(index);
}

function select(index) {
  selected = index;
  for (const g of map.querySelectorAll('.castle')) {
    g.classList.toggle('selected', Number(g.dataset.index) === index);
  }
  drawDetail();
}

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function show({ meta, data }) {
  // 易主紀錄只用來補前任城主，讀不到不影響地圖
  const history = await getJson('data/history.json').catch(() => []);
  castles = new Map(data.map(c => [c.index, c]));
  recent = recentCaptures(data, history, RECENT);
  drawMap();
  drawStats();
  drawLists();
  drawDetail();
  $('updated').textContent = `資料時間：${new Date(meta.last_update).toLocaleString('zh-TW')}`;
}

let loading = false;
async function load() {
  if (loading) return;
  loading = true;
  $('refresh').disabled = true;
  try {
    await show(validate(await getJson(LIVE_URL)));
    $('error').hidden = true;
  } catch (e) {
    console.error(e);
    $('error').hidden = false;
    // 第一次就失敗才退回網站上的備份，避免舊資料蓋掉畫面上較新的
    if (!castles.size) {
      await getJson('data/current.json').then(show).catch(err => {
        console.error(err);
        $('updated').textContent = '';
      });
    }
  } finally {
    loading = false;
    $('refresh').disabled = false;
  }
}

// --- 拖曳、滾輪、雙指縮放 ---
const pointers = new Map();
let dragged = false;

const toMap = (x, y) => new DOMPoint(x, y).matrixTransform(map.getScreenCTM().inverse());

function zoom(factor, clientX, clientY) {
  if (!home) return;
  const w = Math.min(home.w * 1.5, Math.max(home.w / 12, view.w / factor));
  const p = toMap(clientX, clientY);
  setView(zoomAt(view, view.w / w, p.x, p.y));
}

function gesture() {
  const [a, b = a] = [...pointers.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
}

map.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  if (!pointers.size) dragged = false;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
  if (pointers.size > 1) dragged = true;
});

map.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p || !view) return;
  if (!dragged && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) <= 5) return;
  dragged = true;
  map.setPointerCapture(e.pointerId);
  const before = gesture();
  pointers.set(e.pointerId, { ...p, x: e.clientX, y: e.clientY });
  const after = gesture();
  const from = toMap(before.x, before.y), to = toMap(after.x, after.y);
  setView({ ...view, x: view.x + from.x - to.x, y: view.y + from.y - to.y });
  if (before.spread > 0 && after.spread > 0) zoom(after.spread / before.spread, after.x, after.y);
});

for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, e => pointers.delete(e.pointerId));
}
// 拖曳或雙指手勢結束時不可開啟城堡詳情
map.addEventListener('click', e => { if (dragged && e.detail) e.stopPropagation(); }, true);

map.addEventListener('wheel', e => {
  e.preventDefault();
  zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
}, { passive: false });

$('reset').addEventListener('click', () => home && setView(home));
$('refresh').addEventListener('click', load);
$('names').addEventListener('click', () => {
  showNames = !showNames;
  $('names').textContent = showNames ? '顯示編號' : '顯示名稱';
  if (castles.size) drawMap();
});
$('close').addEventListener('click', () => select(null));

new ResizeObserver(() => view && sizeLabels()).observe(map);
load();
setInterval(load, REFRESH_MS);
