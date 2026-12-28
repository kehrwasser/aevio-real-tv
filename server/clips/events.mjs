import { HOUR, idFor } from './model.mjs';
const stop = new Set('aber alle als auch auf aus bei bis das dass dem den der des die ein eine einer eines er es fuer für hat haben im in ist mit nach nicht noch nur oder sie sich sind so über um und vom von vor war was wie wird zu zum zur neue neuen jetzt aktuell heute deutschland nachrichten video live'.split(' '));
export function tokens(value) {
  return new Set(String(value).toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss')
    .match(/[a-z0-9]+/g)?.filter(x => x.length >= 3 && !stop.has(x) && !/^\d+$/.test(x)) || []);
}
export function similarity(a,b) {
  const common = [...a].filter(x => b.has(x)).length;
  return common < 2 ? 0 : common / Math.sqrt(a.size * b.size);
}
export function clusterEvents(articles, now = Date.now()) {
  const events = [];
  const seen = new Set();
  for (const article of [...articles].sort((a,b) => b.publishedAt-a.publishedAt)) {
    const key = article.source.toLowerCase() + ':' + [...tokens(article.title)].sort().join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    const words = tokens(article.title);
    let best, score = 0;
    for (const event of events) {
      // Compare to fixed representative, not a growing union, to avoid topic drift.
      const candidate = similarity(words, event.words);
      if (candidate > score && Math.abs(event.publishedAt-article.publishedAt) < 36*HOUR) { score = candidate; best = event; }
    }
    if (!best || score < .42) {
      best = { id: idFor(article.title), title: article.title, words, articles: [], publishedAt: article.publishedAt };
      events.push(best);
    }
    best.articles.push(article);
  }
  return events.map(event => {
    const sources = [...new Set(event.articles.map(a => a.source.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')))];
    const relevance = Math.log2(1 + sources.length) * 2 + 2 * Math.exp(-Math.max(0,now-event.publishedAt)/(18*HOUR));
    return { ...event, sourceCount: sources.length, relevance };
  }).sort((a,b) => b.relevance-a.relevance);
}
