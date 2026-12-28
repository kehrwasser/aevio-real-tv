import { HOUR } from './model.mjs';
import { similarity, tokens } from './events.mjs';

export function matchClip(clip, events) {
  const title = tokens(clip.title);
  const context = tokens([clip.title, clip.description, clip.topic].join(' '));
  let best = null;
  for (const event of events) {
    const score = Math.max(...event.articles.map(a => {
      const words = tokens(a.title);
      return Math.max(similarity(title, words), similarity(context, words) * .75);
    }));
    if (score >= .33 && (!best || score > best.score)) best = { event, score };
  }
  return best;
}
export function rankClips(clips, events, now = Date.now(), limit = 48) {
  const seen = new Set();
  const candidates = [...clips].sort((a,b) => Number(Boolean(b.thumbnail))-Number(Boolean(a.thumbnail))).flatMap(clip => {
    const key = 'title:' + [...tokens(clip.title)].sort().join(' ');
    const asset = clip.url.replace(/\.(webs|webm|webxl|webxxl|webl)\.h264\.mp4(?:\?.*)?$/i, '.mp4');
    if (seen.has(asset) || (key !== 'title:' && seen.has(key))) return [];
    seen.add(asset); seen.add(key);
    const match = matchClip(clip,events);
    const freshness = Math.exp(-Math.max(0,now-clip.publishedAt)/(14*HOUR));
    // Unmatched short clips are not labelled as news.
    return [{ ...clip, eventId: match?.event.id ?? null, eventTitle: match?.event.title ?? null,
      score: (match ? 3 + match.event.relevance * match.score : 0) + freshness }];
  }).sort((a,b) => b.score-a.score || b.publishedAt-a.publishedAt || a.id.localeCompare(b.id));
  const groups = new Map(), primary = [], extras = [], recent = [];
  for (const clip of candidates) {
    if (!clip.eventId) { recent.push(clip); continue; }
    const count = groups.get(clip.eventId) || 0;
    groups.set(clip.eventId,count+1);
    if (count === 0) primary.push(clip);
    else if (count < 2) extras.push(clip);
  }
  return [...primary, ...extras, ...recent].slice(0,limit);
}
