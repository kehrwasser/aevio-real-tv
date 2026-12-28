import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { gunzipSync } from 'node:zlib';
import { matchChannels } from '../channels.mjs';

export const DEFAULT_EPG_URL = 'https://free-epg.de/api/epg/de.xml.gz';
export const DAY = 86400000;
export const HORIZON = 7 * DAY;
const MAX_DOWNLOAD = 32 * 1024 * 1024;
const MAX_XML = 96 * 1024 * 1024;
const MAX_PROGRAMMES = 600;
const parser = new XMLParser({ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,processEntities:true});
const list = value => value == null ? [] : Array.isArray(value) ? value : [value];
const value = element => String(typeof element === 'object' && element ? element['#text'] ?? '' : element ?? '').trim();
const german = elements => {
  const options = list(elements);
  return value(options.find(x => /^de(?:[-_]|$)/i.test(x?.['@_lang'] ?? '')) ?? options[0]);
};

export function parseXmltvTime(raw) {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*([+-])(\d{2})(\d{2})|\s*UTC)?$/.exec(String(raw ?? '').trim());
  if (!match) return NaN;
  const [,y,m,d,h,min,s='00',sign,oh='00',om='00'] = match;
  const date = new Date(Date.UTC(+y,+m-1,+d,+h,+min,+s));
  if (date.getUTCFullYear()!==+y || date.getUTCMonth()!==+m-1 || date.getUTCDate()!==+d ||
      date.getUTCHours()!==+h || date.getUTCMinutes()!==+min || date.getUTCSeconds()!==+s || +oh>23 || +om>59) return NaN;
  return date.getTime() - (sign === '-' ? -1 : 1) * (+oh*60 + +om) * 60000;
}

export function parseXmltv(xml, now = Date.now()) {
  // Common XMLTV files include a harmless external DTD declaration. Strip it;
  // reject internal subsets, custom entities, and any remaining declarations.
  xml = xml.replace(/<!DOCTYPE\s+tv\s+SYSTEM\s+["'][^"'<>\[\]]+["']\s*>/i,'');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('Unsupported XML declaration');
  if (XMLValidator.validate(xml) !== true) throw Error('Invalid XMLTV document');
  const tv = parser.parse(xml)?.tv;
  if (!tv || typeof tv !== 'object') throw Error('Invalid XMLTV root');
  const mapping = matchChannels(list(tv.channel).flatMap(channel => {
    const id = channel?.['@_id'];
    return id ? [{id,names:list(channel['display-name']).map(value)}] : [];
  }));
  const channels = Object.create(null);
  for (const item of list(tv.programme)) {
    const name = mapping.get(item?.['@_channel']);
    if (!name) continue;
    const start = parseXmltvTime(item['@_start']), end = parseXmltvTime(item['@_stop']);
    const title = german(item.title).slice(0,300);
    if (!title || !Number.isFinite(start) || !Number.isFinite(end) || end<=start || end<=now || start>=now+HORIZON) continue;
    (channels[name] ??= []).push({
      title, start, end, description:german(item.desc).slice(0,2000),
      subtitle:german(item['sub-title']).slice(0,300)
    });
  }
  for (const [name, programmes] of Object.entries(channels)) {
    const seen = new Set();
    channels[name] = programmes.sort((a,b)=>a.start-b.start || a.end-b.end).filter(p=>{
      const key = p.start;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).slice(0,MAX_PROGRAMMES);
  }
  if (!Object.keys(channels).length) throw Error('XMLTV has no current or upcoming mapped programmes');
  return channels;
}

export function xmltvProvider({url=DEFAULT_EPG_URL,name=url===DEFAULT_EPG_URL?'FreeEPG':'XMLTV',fetcher=fetch}={}) {
  const parsed = new URL(url);
  if (parsed.protocol!=='https:' || parsed.username || parsed.password) throw Error('EPG source must be an HTTPS URL without embedded credentials');
  return {name,url,async discover(now, signal) {
    const deadline = AbortSignal.timeout(25000);
    const response = await fetcher(url,{signal:signal?AbortSignal.any([signal,deadline]):deadline,
      headers:{Accept:'application/xml, text/xml, application/gzip, */*'},redirect:'follow'});
    if (!response.ok || !response.body) throw Error('EPG HTTP '+response.status);
    const reader = response.body.getReader(), chunks=[];
    let size=0;
    try {
      while (true) {
        const {done,value} = await reader.read();
        if (done) break;
        size+=value.byteLength;
        if (size>MAX_DOWNLOAD) throw Error('EPG download exceeds size limit');
        chunks.push(Buffer.from(value));
      }
    } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
    const bytes=Buffer.concat(chunks);
    const xml=bytes[0]===0x1f && bytes[1]===0x8b ? gunzipSync(bytes,{maxOutputLength:MAX_XML}) : bytes;
    return parseXmltv(xml.toString('utf8'),now);
  }};
}
