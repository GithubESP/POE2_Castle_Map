export function orient(x, y, { flipX, flipY, rotateDeg, scaleY = 1 }) {
  const fx = flipX ? -x : x, fy = (flipY ? -y : y) * scaleY;
  const a = rotateDeg * Math.PI / 180;
  return [fx * Math.cos(a) - fy * Math.sin(a), fx * Math.sin(a) + fy * Math.cos(a)];
}

export function factionStats(castles) {
  const by = new Map();
  for (const c of castles) {
    const name = c.faction ?? '未佔領';
    const s = by.get(name) ?? { faction: name, castles: 0, commanders: 0 };
    by.set(name, { ...s, castles: s.castles + 1, commanders: s.commanders + (c.commanders || 0) });
  }
  return [...by.values()]
    .map(s => ({ faction: s.faction, castles: s.castles, share: s.castles / castles.length, commanders: s.commanders }))
    .sort((a, b) => b.castles - a.castles);
}

export function zoomAt({ x, y, w, h }, factor, px, py) {
  return { x: px - (px - x) / factor, y: py - (py - y) / factor, w: w / factor, h: h / factor };
}

// 依官方佔領時間取最新的 n 座；前任城主只有本站記到易主時才知道
export function recentCaptures(castles, history, n) {
  return castles.filter(c => c.account && c.captured)
    .sort((a, b) => Date.parse(b.captured) - Date.parse(a.captured))
    .slice(0, n)
    .map(c => ({
      index: c.index, account: c.account, faction: c.faction, captured: c.captured,
      from: history.findLast(e => e.index === c.index && e.captured === c.captured)?.from ?? null,
    }));
}

// ponytail: API 不提供攻擊者，以「相鄰的敵對城堡」推測
export function attackArrows(castles) {
  const by = new Map(castles.map(c => [c.index, c]));
  return castles.filter(c => c.flags?.UnderAttack).flatMap(target =>
    target.adjacent_castle_indices.map(i => by.get(i))
      .filter(c => c?.faction && c.faction !== target.faction && !c.flags?.Destroyed)
      .map(c => ({ from: c.index, to: target.index, faction: c.faction })));
}

export function validate(json) {
  const ok = typeof json?.meta?.last_update === 'string'
    && Array.isArray(json.data) && json.data.length > 0
    && json.data.every(c => [c?.index, c?.block_x, c?.block_y].every(Number.isFinite)
      && Array.isArray(c.adjacent_castle_indices)
      && [c.faction, c.account, c.captured].every(v => v === null || typeof v === 'string'));
  if (!ok) throw new Error('API 回應格式不符');
  return json;
}
