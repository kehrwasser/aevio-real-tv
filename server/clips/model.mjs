import { createHash } from 'node:crypto';

export const HOUR = 3600000;
export const MAX_AGE = 48 * HOUR;
export const MAX_DURATION = 600;
export const idFor = value => createHash('sha256').update(value).digest('hex').slice(0, 24);
export const text = value => typeof value === 'string' ? value.trim() : '';
export function httpsUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
}
export function normalizeClip(input, now = Date.now()) {
  const title = text(input.title), source = text(input.source), url = httpsUrl(input.url);
  const publishedAt = Number(input.publishedAt), duration = Number(input.duration);
  if (!title || !source || !url || !Number.isFinite(publishedAt) || publishedAt > now + 5 * 60000 ||
      publishedAt < now - MAX_AGE || !Number.isFinite(duration) || duration < 10 || duration > MAX_DURATION) return null;
  return { id: idFor(url), title, source, topic: text(input.topic), description: text(input.description),
    url, pageUrl: httpsUrl(input.pageUrl), thumbnail: httpsUrl(input.thumbnail),
    publishedAt, duration, format: /\.m3u8(?:[?#]|$)/i.test(url) ? 'hls' : 'mp4' };
}
export async function fetchData(fetcher, url, options = {}) {
  const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response;
}
