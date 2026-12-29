// Cloudflare Worker：代抓官方城堡 API（加跨網域標頭給地圖網頁用），並定時觸發 GitHub 記錄易主
const API = 'https://web.poecdn.com/api/endgame-castles/Conquerors%20of%20Wraeclast';
const ORIGIN = 'https://githubesp.github.io';
const DISPATCH = 'https://api.github.com/repos/GithubESP/POE2_Castle_Map/actions/workflows/update.yml/dispatches';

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

  // Cron Trigger：GitHub 自己的排程常延遲好幾小時，改由這裡觸發
  async scheduled(event, env) {
    if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN secret is not set');
    const res = await fetch(DISPATCH, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'poe2-castle-worker',
        'x-github-api-version': '2022-11-28',
      },
      body: JSON.stringify({ ref: 'main' }),
    });
    if (!res.ok) throw new Error(`GitHub dispatch HTTP ${res.status}`);
  },
};
