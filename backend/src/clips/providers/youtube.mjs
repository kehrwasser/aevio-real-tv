import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { fetchData, idFor, text, HOUR, httpsUrl } from '../model.mjs';

// Canonical IDs from the channels' own pages and advertised Atom URLs.
export const YOUTUBE_CHANNELS = [
  ['Topfvollgold','UC-1QyV5znTbu0PyUpmdQe2w'],
  ['Übermedien','UCeNWr9MGGJ5xQDVDDYbEeXg'],
  ['Orangeflix (Massengeschmack-TV)','UCj089h5WsDdh1q8t54K3ZCw'],
  ['Jung & Naiv','UCv1WDP5EiipMQ__C4Cg6aow'],
  ['Christian Rieck','UCSExr_QUT6h-4sGW5hGjrCA'],
  ['Die Neuen Zwanziger','UCp7sTAeN75XLCDYT4mqE3LA'],
  ['Die Filmanalyse','UCN29LJGZ8FY30ysxdTnDsaw'],
  ['Der Dunkle Parabelritter','UCK4LDHLxBqiAtcwCm4z7DRg'],
  ['Geld für die Welt','UCqLv2nTsMB_FXtQRFNXjWhA'],
  ['Wohlstand für Alle','UCRprqV4FxwrWQJbZ0VLFS_g'],
  ['Krall & Bubeck','UC1lcA9yIr-6brMzptYk_fwA'],
  ['Methodisch inkorrekt','UCa8qyXCS-FTs0fHD6HJeyiw'],
  ['MEGA | Martin Moder','UCcI7BrrJQk1C5xhHWqAxu3w'],
  ['Doktor Whatson','UCesjlAoEgN_Sz_cKTvKEmmw'],
  ['Hoaxilla','UCJlOsGhKbzpwEZWZGKfZw0Q'],
  ['Kaptorga','UCu18fy-t77sshrC-H4yCzEw'],
  ['Fabiologe','UChYwAynnzZdL55bKKPrJqhA'],
  ['Science Busters','UCq5k8FpLlxHQFwTBfoZ3iDw']
].map(([name, channelId]) => ({name, channelId}));

export const YOUTUBE_MAX_AGE = 30 * 24 * HOUR;
const parser = new XMLParser({ignoreAttributes:false,parseTagValue:false,processEntities:true});
const value = x => text(typeof x === 'object' && x ? x['#text'] : x);
const list = x => x == null ? [] : [x].flat();
const channelPattern = /^UC[A-Za-z0-9_-]{22}$/;
const videoPattern = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTubeFeed(xml, channel, now = Date.now()) {
  if (xml.length > 1024 * 1024 || /<!DOCTYPE/i.test(xml) || XMLValidator.validate(xml) !== true) throw Error('Invalid YouTube Atom XML');
  const feed = parser.parse(xml)?.feed;
  const id = value(feed?.['yt:channelId']);
  // Feed-level IDs omit UC; individual entries use the full ID.
  if (!channelPattern.test(channel.channelId) || !feed || ![channel.channelId,channel.channelId.slice(2)].includes(id))
    throw Error('Unexpected YouTube channel');
  const seen = new Set();
  return list(feed.entry).slice(0,30).flatMap(entry => {
    const videoId = value(entry['yt:videoId']);
    const publishedAt = Date.parse(value(entry.published));
    const title = value(entry.title);
    if (!videoPattern.test(videoId) || value(entry['yt:channelId']) !== channel.channelId ||
        !title || seen.has(videoId) || !Number.isFinite(publishedAt) ||
        publishedAt < now-YOUTUBE_MAX_AGE || publishedAt > now+300000) return [];
    seen.add(videoId);
    const pageUrl = 'https://www.youtube.com/watch?v='+videoId;
    const group = entry['media:group'];
    const thumbnail = httpsUrl(list(group?.['media:thumbnail'])[0]?.['@_url']);
    // Only the official image host and artwork corresponding to this video.
    let verifiedThumbnail = '';
    if (thumbnail) {
      const image = new URL(thumbnail);
      if (image.hostname === 'i.ytimg.com' && !image.port && image.pathname.startsWith('/vi/'+videoId+'/')) verifiedThumbnail = thumbnail;
    }
    return [{id:idFor(pageUrl),title,source:value(feed.title) || channel.name,topic:'',
      description:value(group?.['media:description']),url:pageUrl,pageUrl,
      thumbnail:verifiedThumbnail || 'https://i.ytimg.com/vi/'+videoId+'/hqdefault.jpg',
      publishedAt,duration:null,format:'youtube',videoId,channelId:channel.channelId}];
  });
}
export function youtubeProvider(channel, fetcher = fetch) {
  if (!channelPattern.test(channel.channelId)) throw Error('Invalid YouTube channel ID');
  return {name:'YouTube: '+channel.name, async discover(now) {
    // Official channel pages advertise /feeds/videos.xml (not the generic
    // pubsub /xml/feeds/videos.xml document).
    const url = 'https://www.youtube.com/feeds/videos.xml?channel_id='+channel.channelId;
    const response = await fetchData(fetcher,url,{headers:{accept:'application/atom+xml, application/xml'}});
    return parseYouTubeFeed(await response.text(),channel,now);
  }};
}
