import { SaxesParser } from 'saxes';
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { matchChannels } from '../channels.mjs';

export const DEFAULT_EPG_URL = 'https://free-epg.de/api/epg/de.xml.gz';
export const DAY = 86400000;
export const HORIZON = 7 * DAY;
// Some providers (or HTTP proxies) deliver large, already-decoded XML even
// at a .gz URL. Limit both the HTTP stream and the expanded XML independently.
const MAX_DOWNLOAD = 128 * 1024 * 1024;
const MAX_XML = 192 * 1024 * 1024;
const MAX_PROGRAMMES = 600;

export function parseXmltvTime(raw) {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*([+-])(\d{2})(\d{2})|\s*UTC)?$/.exec(String(raw ?? '').trim());
  if (!match) return NaN;
  const [,y,m,d,h,min,s='00',sign,oh='00',om='00'] = match;
  const date = new Date(Date.UTC(+y,+m-1,+d,+h,+min,+s));
  if (date.getUTCFullYear()!==+y || date.getUTCMonth()!==+m-1 || date.getUTCDate()!==+d ||
      date.getUTCHours()!==+h || date.getUTCMinutes()!==+min || date.getUTCSeconds()!==+s || +oh>23 || +om>59) return NaN;
  return date.getTime() - (sign === '-' ? -1 : 1) * (+oh*60 + +om) * 60000;
}

function createCollector(now) {
  const parser=new SaxesParser(), channels=Object.create(null), entries=[];
  let depth=0, root=false, mapping, channel, programme, field;
  const german = text => /^de(?:[-_]|$)/i.test(text);
  parser.on('error',err=>{throw err;});
  // SAX does not download the DTD. Only allow the conventional external
  // XMLTV declaration; reject internal subsets and custom entity declarations.
  parser.on('doctype',doctype=>{
    if (!/^\s*tv\s+SYSTEM\s+["'][^"'<>\[\]]+["']\s*$/i.test(doctype)) throw Error('Unsupported XML declaration');
  });
  parser.on('opentag',tag=>{
    depth++;
    if (depth===1) {
      if (tag.name!=='tv') throw Error('Invalid XMLTV root');
      root=true;
    }
    if (depth===2 && tag.name==='channel') {
      if (mapping) throw Error('XMLTV channel follows programmes');
      if (entries.length>=50000) throw Error('Too many XMLTV channels');
      channel={id:tag.attributes.id,names:[]};
    }
    if (depth===2 && tag.name==='programme') {
      mapping ??= matchChannels(entries);
      const name=mapping.get(tag.attributes.channel);
      if (!name) return;
      const start=parseXmltvTime(tag.attributes.start),end=parseXmltvTime(tag.attributes.stop);
      if (!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end<=now||start>=now+HORIZON) return;
      programme={name,start,end,fields:{}};
    }
    if(depth===3 && ((channel && tag.name==='display-name') || (programme && ['title','sub-title','desc'].includes(tag.name)))) {
      field={name:tag.name,lang:tag.attributes.lang??'',text:'',limit:tag.name==='desc'?2000:300};
    }
  });
  function collectText(text) {
    if(field) field.text+=text.slice(0,Math.max(0,field.limit-field.text.length));
  }
  parser.on('text',collectText);
  parser.on('cdata',collectText);
  parser.on('closetag',tag=>{
    if(depth===3 && field) {
      const text=field.text.trim();
      if(channel && text && channel.names.length<20) channel.names.push(text);
      if(programme && text) {
        const previous=programme.fields[field.name];
        if(!previous || (!german(previous.lang)&&german(field.lang))) programme.fields[field.name]={text,lang:field.lang};
      }
      field=undefined;
    }
    if(depth===2 && tag.name==='channel') {
      if(channel?.id) entries.push(channel);
      channel=undefined;
    }
    if(depth===2 && tag.name==='programme') {
      if(programme?.fields.title) {
        const {name,start,end,fields}=programme;
        const items=channels[name]??=[];
        // Bound memory independently of input size, including duplicate feeds.
        if(items.length<MAX_PROGRAMMES*4) items.push({title:fields.title.text,start,end,
          description:fields.desc?.text??'',subtitle:fields['sub-title']?.text??''});
      }
      programme=undefined;
    }
    depth--;
  });
  return {write:xml=>parser.write(xml),finish(){
    parser.close();
    if(!root) throw Error('Invalid XMLTV root');
    for (const [name, programmes] of Object.entries(channels)) {
      const seen=new Set();
      channels[name]=programmes.sort((a,b)=>a.start-b.start||a.end-b.end).filter(p=>{
        if(seen.has(p.start)) return false;
        seen.add(p.start);return true;
      }).slice(0,MAX_PROGRAMMES);
    }
    if(!Object.keys(channels).length) throw Error('XMLTV has no current or upcoming mapped programmes');
    return channels;
  }};
}

export function parseXmltv(xml, now=Date.now()) {
  const collector=createCollector(now);
  collector.write(xml);
  return collector.finish();
}

async function parseResponse(response,now) {
  const stream=Readable.fromWeb(response.body);
  const iterator=stream[Symbol.asyncIterator]();
  let downloadSize=0;
  async function next() {
    const result=await iterator.next();
    if(!result.done) {
      downloadSize+=result.value.byteLength;
      if(downloadSize>MAX_DOWNLOAD) throw Error('EPG download exceeds size limit');
    }
    return result;
  }
  let prefix=Buffer.alloc(0);
  let input,output;
  try {
    while(prefix.length<2) {
      const part=await next();
      if(part.done) break;
      prefix=Buffer.concat([prefix,Buffer.from(part.value)]);
    }
    async function* chunks(){
      if(prefix.length) yield prefix;
      for(let part=await next();!part.done;part=await next()) yield part.value;
    }
    input=Readable.from(chunks());
    output=prefix[0]===0x1f&&prefix[1]===0x8b ? input.pipe(createGunzip()) : input;
    if(output!==input) input.on('error',err=>output.destroy(err));
    const collector=createCollector(now),decoder=new TextDecoder('utf-8',{fatal:true});
    let decodedSize=0;
    for await(const part of output) {
      decodedSize+=part.byteLength;
      if(decodedSize>MAX_XML) throw Error('EPG XML exceeds size limit');
      collector.write(decoder.decode(part,{stream:true}));
    }
    collector.write(decoder.decode());
    return collector.finish();
  } finally {output?.destroy();input?.destroy();stream.destroy();}
}

export function xmltvProvider({url=DEFAULT_EPG_URL,name=url===DEFAULT_EPG_URL?'FreeEPG':'XMLTV',fetcher=fetch}={}) {
  const parsed=new URL(url);
  if(parsed.protocol!=='https:'||parsed.username||parsed.password) throw Error('EPG source must be an HTTPS URL without embedded credentials');
  return {name,url,async discover(now,signal){
    const deadline=AbortSignal.timeout(60000);
    const response=await fetcher(url,{signal:signal?AbortSignal.any([signal,deadline]):deadline,
      headers:{Accept:'application/xml, text/xml, application/gzip, */*'},redirect:'follow'});
    if(!response.ok||!response.body) throw Error('EPG HTTP '+response.status);
    return parseResponse(response,now);
  }};
}
