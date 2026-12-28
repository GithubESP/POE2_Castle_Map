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
