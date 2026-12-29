import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { validate, isDefection } from '../lib.js';

const LEAGUE = 'Conquerors of Wraeclast';
const API = `https://web.poecdn.com/api/endgame-castles/${encodeURIComponent(LEAGUE)}`;

export { validate };

// seen：本次資料時間。叛變時官方佔領時間可能不變，用它當事件時間
export function diff(prev, next, seen) {
  const before = new Map((prev ?? []).map(c => [c.index, c]));
  const owner = c => ({ faction: c.faction, account: c.account });
  return next.flatMap(c => {
    const p = before.get(c.index);
    if (!p || (p.captured === c.captured && p.faction === c.faction && p.account === c.account)) return [];
    const event = { index: c.index, captured: c.captured, from: owner(p), to: owner(c) };
    return [isDefection(event) ? { ...event, at: p.captured === c.captured ? seen : c.captured } : event];
  });
}

// meta.last_update 一直在變，只看城堡資料，避免每次跑都 commit
export const changed = (prev, next) => JSON.stringify(prev?.data) !== JSON.stringify(next.data);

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
  const events = diff(prev?.data, next.data, next.meta.last_update);
  await mkdir('data', { recursive: true });
  await writeFile('data/history.json', JSON.stringify([...history, ...events]));
  if (changed(prev, next)) await writeFile('data/current.json', JSON.stringify(next));
  console.log(`${next.data.length} castles, ${events.length} captures`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
