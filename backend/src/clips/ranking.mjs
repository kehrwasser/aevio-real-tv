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
  const editorial = clips.filter(clip=>clip.format === 'youtube');
  const candidates = clips.filter(clip=>clip.format !== 'youtube').sort((a,b) => Number(Boolean(b.thumbnail))-Number(Boolean(a.thumbnail))).flatMap(clip => {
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
  const news = [...primary, ...extras, ...recent];
  // Editorial subscriptions do not need an event match. Take the newest
  // upload per channel first, then a second, before mixing with news.
  const channels = new Map(), videos = new Set();
  for (const clip of editorial.sort((a,b)=>b.publishedAt-a.publishedAt || a.id.localeCompare(b.id))) {
    if (videos.has(clip.videoId)) continue;
    videos.add(clip.videoId);
    const items = channels.get(clip.channelId) ?? [];
    if (items.length < 2) items.push({...clip,eventId:null,eventTitle:null,score:Math.exp(-Math.max(0,now-clip.publishedAt)/(7*24*HOUR))});
    channels.set(clip.channelId,items);
  }
  const subscriptions = [...channels.values()].map(items=>items[0])
    .concat([...channels.values()].flatMap(items=>items.slice(1)).sort((a,b)=>b.publishedAt-a.publishedAt));
  const result = [];
  for (let i=0; result.length<limit && (i<news.length || i<subscriptions.length); i++) {
    if (news[i]) result.push(news[i]);
    if (subscriptions[i] && result.length<limit) result.push(subscriptions[i]);
  }
  return result;
}
