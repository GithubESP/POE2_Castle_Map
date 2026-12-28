import { orient, factionStats, zoomAt } from './lib.js';

// 座標方向：拿到遊戲截圖後在這裡校正（SVG 的 Y 軸朝下）
const ORIENT = { flipX: false, flipY: false, rotateDeg: 0 };
const COLORS = { Karui: '#c0453b', Ezomyte: '#3f74c9', Maraketh: '#c99a2e' };
const REFRESH_MS = 5 * 60 * 1000;
const PAD = 2;

const $ = id => document.getElementById(id);
const map = $('map');
const color = faction => Object.hasOwn(COLORS, faction) ? COLORS[faction] : '#777';
const factionName = c => c.faction ?? '未佔領';

let castles = new Map(), selected = null, view = null, home = null;

function svg(tag, attrs, parent) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent?.append(el);
  return el;
}

function setView(next) {
  view = next;
  map.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
}

function drawMap() {
  const at = new Map([...castles.values()].map(c => [c.index, orient(c.block_x, c.block_y, ORIENT)]));
  const focused = document.activeElement?.dataset?.index;
  map.replaceChildren();

  const land = svg('g', { class: 'territory' }, map);
  for (const c of castles.values()) {
    const [cx, cy] = at.get(c.index);
    svg('circle', { class: 'land', cx, cy, r: 1.5 }, land).style.setProperty('--c', color(c.faction));
  }

  const roads = svg('g', {}, map);
  for (const c of castles.values()) {
    for (const i of c.adjacent_castle_indices) {
      if (i <= c.index || !castles.has(i)) continue;
      const [x1, y1] = at.get(c.index), [x2, y2] = at.get(i);
      const front = c.faction && castles.get(i).faction && c.faction !== castles.get(i).faction;
      svg('line', { class: front ? 'road front' : 'road', x1, y1, x2, y2 }, roads);
    }
  }

  for (const c of castles.values()) {
    const [x, y] = at.get(c.index);
    const destroyed = c.flags?.Destroyed ? ' destroyed' : '';
    const g = svg('g', {
      class: `castle${destroyed}${c.index === selected ? ' selected' : ''}`,
      transform: `translate(${x} ${y})`, tabindex: 0, role: 'button',
      'aria-label': `城堡 ${c.index}，${factionName(c)}`, 'data-index': c.index,
    }, map);
    g.style.setProperty('--c', color(c.faction));
    svg('circle', { class: 'hit', r: 0.5 }, g);
    svg('circle', { class: 'dot', r: 0.4 }, g);
    svg('text', {}, g).textContent = c.index;
    g.addEventListener('click', () => select(c.index));
    g.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      select(c.index);
    });
  }
  if (focused !== undefined) map.querySelector(`[data-index="${focused}"]`)?.focus();

  if (!home) {
    const xs = [...at.values()].map(p => p[0]), ys = [...at.values()].map(p => p[1]);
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
  $('title').textContent = `城堡 ${c.index}${c.flags?.Destroyed ? '（已摧毀）' : ''}`;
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

function select(index) {
  selected = index;
  for (const g of map.querySelectorAll('.castle')) {
    g.classList.toggle('selected', Number(g.dataset.index) === index);
  }
  drawDetail();
}

async function load() {
  try {
    const res = await fetch('data/current.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { meta, data } = await res.json();
    castles = new Map(data.map(c => [c.index, c]));
    drawMap();
    drawStats();
    drawDetail();
    $('updated').textContent = `資料時間：${new Date(meta.last_update).toLocaleString('zh-TW')}`;
    $('error').hidden = true;
  } catch (e) {
    console.error(e);
    $('error').hidden = false;
    if (!castles.size) $('updated').textContent = '';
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
$('close').addEventListener('click', () => select(null));

load();
setInterval(load, REFRESH_MS);
