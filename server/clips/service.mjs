import { NEWS_FEEDS, rssProvider } from './providers/news.mjs';
import { mediathekProvider } from './providers/mediathek.mjs';
import { tagesschauProvider } from './providers/tagesschau.mjs';
import { clusterEvents } from './events.mjs';
import { rankClips } from './ranking.mjs';
import { MAX_AGE } from './model.mjs';

export const REFRESH_MS = 5 * 60000;
export function createClipsService({
  newsProviders = NEWS_FEEDS.map(feed => rssProvider(feed)),
  clipProviders = [tagesschauProvider(), mediathekProvider()],
  refreshMs = REFRESH_MS, clock = Date.now, cache = new Map()
} = {}) {
  let snapshot, attemptedAt = -Infinity, pending;
  async function collect(providers, now) {
    return Promise.all(providers.map(async provider => {
      try {
        const data = await provider.discover(now);
        cache.set(provider.name, data);
        return { name: provider.name, status: 'ok', data };
      } catch {
        const data = (cache.get(provider.name) || []).filter(item => item.publishedAt >= now - MAX_AGE);
        return { name: provider.name, status: data.length ? 'stale' : 'unavailable', data };
      }
    }));
  }
  function refresh() {
    if (pending) return pending;
    const now = clock();
    if (snapshot && now - attemptedAt < refreshMs) return Promise.resolve(snapshot);
    attemptedAt = now;
    pending = (async () => {
      const [news, media] = await Promise.all([collect(newsProviders, now), collect(clipProviders, now)]);
      const events = clusterEvents(news.flatMap(p => p.data), now);
      const clips = rankClips(media.flatMap(p => p.data), events, now);
      snapshot = { updatedAt: now, clips, providers: [...news, ...media].map(({name,status}) => ({name,status})) };
      return snapshot;
    })().finally(() => { pending = undefined; });
    return pending;
  }
  return { refresh };
}
export function startRefresh(service, interval = REFRESH_MS) {
  const update = () => { void service.refresh().catch(() => {}); };
  update();
  const timer = setInterval(update, interval);
  timer.unref();
  return () => clearInterval(timer);
}
export function clipsMiddleware(service = createClipsService()) {
  return async (req,res,next) => {
    if (req.url?.split('?')[0] !== '/api/clips') return next();
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('Cache-Control','no-store');
    if (req.method !== 'GET') { res.statusCode = 405; res.setHeader('Allow','GET'); return res.end('{}'); }
    try { res.end(JSON.stringify(await service.refresh())); }
    catch { res.statusCode = 503; res.end(JSON.stringify({ error: 'Clips unavailable' })); }
  };
}
