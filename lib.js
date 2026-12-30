export function orient(x, y, { flipX, flipY, rotateDeg }) {
  const fx = flipX ? -x : x, fy = flipY ? -y : y;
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

// 叛變：同一座城、城主沒變、陣營變了
export const isDefection = e => Boolean(e.from.account) && e.from.account === e.to?.account && e.from.faction !== e.to.faction;

// 最新的 n 筆事件：佔領依官方時間（前任城主只有本站記到才知道），叛變來自本站紀錄
export function recentCaptures(castles, history, n) {
  const defections = history.filter(isDefection).map(e => ({
    index: e.index, account: e.to.account, faction: e.to.faction, captured: e.at ?? e.captured,
    from: e.from, defected: true,
  }));
  const captures = castles.filter(c => c.account && c.captured).flatMap(c => {
    const same = history.filter(e => e.index === c.index && e.captured === c.captured);
    const defected = same.find(isDefection);
    // 叛變時間就是佔領時間：已列在叛變事件，不重複
    if (defected && (defected.at ?? defected.captured) === c.captured) return [];
    const taken = same.findLast(e => !isDefection(e));
    // 佔領後才叛變的，佔領那筆要用叛變前的陣營
    return [{
      index: c.index, account: c.account, faction: defected?.from.faction ?? c.faction,
      captured: c.captured, from: taken?.from ?? null, defected: false,
    }];
  });
  return [...defections, ...captures]
    .sort((a, b) => Date.parse(b.captured) - Date.parse(a.captured))
    .slice(0, n);
}

// ponytail: API 不提供攻擊者，以「相鄰的敵對城堡」推測；相鄰沒有敵人就取直線距離最近的一座
export function attackArrows(castles) {
  const by = new Map(castles.map(c => [c.index, c]));
  return castles.filter(c => c.flags?.UnderAttack).flatMap(target => {
    const hostile = c => c?.faction && c.faction !== target.faction && !c.flags?.Destroyed;
    const distance = c => Math.hypot(c.block_x - target.block_x, c.block_y - target.block_y);
    let from = target.adjacent_castle_indices.map(i => by.get(i)).filter(hostile);
    if (!from.length) from = castles.filter(hostile).sort((a, b) => distance(a) - distance(b)).slice(0, 1);
    return from.map(c => ({ from: c.index, to: target.index, faction: c.faction }));
  });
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
