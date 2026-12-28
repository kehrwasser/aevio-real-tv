import { XMLParser } from 'fast-xml-parser';
import { fetchData, httpsUrl, text, idFor, MAX_AGE } from '../model.mjs';

export const NEWS_FEEDS = [
  { name: 'Google News', url: 'https://news.google.com/rss?hl=de&gl=DE&ceid=DE:de' },
  { name: 'Tagesschau', url: 'https://www.tagesschau.de/infoservices/alle-meldungen-100~rss2.xml' }
];
const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: false, processEntities: true });
const value = x => text(typeof x === 'object' && x ? x['#text'] : x);

export function parseRss(xml, feed, now = Date.now()) {
  if (/<!DOCTYPE/i.test(xml)) throw new Error('Unexpected XML doctype');
  const channel = parser.parse(xml)?.rss?.channel;
  if (!channel) throw new Error('Invalid RSS feed');
  const items = channel.item ? [channel.item].flat() : [];
  return items.slice(0, 150).flatMap(item => {
    const source = value(item.source) || feed.name;
    const rawTitle = value(item.title);
    const title = rawTitle.endsWith(' - ' + source) ? rawTitle.slice(0, -source.length - 3) : rawTitle;
    const url = httpsUrl(value(item.link));
    const publishedAt = Date.parse(value(item.pubDate));
    if (!title || !url || !Number.isFinite(publishedAt) || publishedAt < now - MAX_AGE || publishedAt > now + 300000) return [];
    return [{ id: idFor(url), title, source, url, publishedAt }];
  });
}
export function rssProvider(feed, fetcher = fetch) {
  return { name: feed.name, async discover(now) {
    return parseRss(await (await fetchData(fetcher, feed.url)).text(), feed, now);
  }};
}
