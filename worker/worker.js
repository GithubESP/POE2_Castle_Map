// Cloudflare Worker：代抓官方城堡 API，加上跨網域標頭給地圖網頁用
const API = 'https://web.poecdn.com/api/endgame-castles/Conquerors%20of%20Wraeclast';
const ORIGIN = 'https://githubesp.github.io';

const reply = (body, status) => new Response(body, {
  status,
  headers: {
    'access-control-allow-origin': ORIGIN,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  },
});

export default {
  async fetch(request) {
    if (request.method !== 'GET') return reply('{"error":"method not allowed"}', 405);
    try {
      // 邊緣快取 60 秒，很多人一起按也不會一直打官方
      const res = await fetch(API, { cf: { cacheTtl: 60, cacheEverything: true } });
      if (!res.ok) return reply(JSON.stringify({ error: `API HTTP ${res.status}` }), 502);
      return reply(await res.text(), 200);
    } catch {
      return reply('{"error":"API unreachable"}', 502);
    }
  },
};
