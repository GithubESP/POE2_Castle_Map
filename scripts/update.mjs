import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const LEAGUE = 'Conquerors of Wraeclast';
const API = `https://web.poecdn.com/api/endgame-castles/${encodeURIComponent(LEAGUE)}`;

export function validate(json) {
  const ok = typeof json?.meta?.last_update === 'string'
    && Array.isArray(json.data) && json.data.length > 0
    && json.data.every(c => [c?.index, c?.block_x, c?.block_y].every(Number.isFinite)
      && Array.isArray(c.adjacent_castle_indices)
      && [c.faction, c.account, c.captured].every(v => v === null || typeof v === 'string'));
  if (!ok) throw new Error('API 回應格式不符');
  return json;
}

export function diff(prev, next) {
  const before = new Map((prev ?? []).map(c => [c.index, c]));
  const owner = c => ({ faction: c.faction, account: c.account });
  return next.flatMap(c => {
    const p = before.get(c.index);
    if (!p || (p.captured === c.captured && p.faction === c.faction && p.account === c.account)) return [];
    return [{ index: c.index, captured: c.captured, from: owner(p), to: owner(c) }];
  });
}

// 檔案不存在回傳 null；壞掉的 JSON 直接 throw，避免把歷史蓋掉
async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

async function main() {
  const res = await fetch(API, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`API HTTP ${res.status}`);
  const next = validate(await res.json());
  const prev = await readJson('data/current.json');
  const history = (await readJson('data/history.json')) ?? [];
  const events = diff(prev?.data, next.data);
  await mkdir('data', { recursive: true });
  await writeFile('data/history.json', JSON.stringify([...history, ...events]));
  await writeFile('data/current.json', JSON.stringify(next));
  console.log(`${next.data.length} castles, ${events.length} captures`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
