import { fetchData, normalizeClip } from '../model.mjs';

export const MEDIATHEK_URL = 'https://mediathekviewweb.de/api/query';
export function parseMediathek(payload, now = Date.now()) {
  if (!Array.isArray(payload?.result?.results)) throw new Error('Invalid MediathekView response');
  return payload.result.results.map(item => normalizeClip({
    title: item.title, source: item.channel, topic: item.topic, description: item.description,
    url: item.url_video || item.url_video_hd || item.url_video_low,
    pageUrl: item.url_website, thumbnail: item.thumbnail, duration: item.duration,
    publishedAt: Number(item.timestamp) * 1000
  }, now)).filter(Boolean);
}
export function mediathekProvider(fetcher = fetch) {
  return { name: 'MediathekView', async discover(now) {
    const response = await fetchData(fetcher, MEDIATHEK_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queries: [], sortBy: 'timestamp', sortOrder: 'desc', future: false,
        offset: 0, size: 250, duration_min: 10, duration_max: 600 })
    });
    return parseMediathek(await response.json(), now);
  }};
}
