import {test} from 'node:test';
import assert from 'node:assert/strict';
import {YOUTUBE_CHANNELS, parseYouTubeFeed, youtubeProvider, YOUTUBE_MAX_AGE} from '../src/clips/providers/youtube.mjs';
import {rankClips} from '../src/clips/ranking.mjs';
import {createClipsService} from '../src/clips/service.mjs';
import {createThumbnailService} from '../src/clips/thumbnails.mjs';

const now=Date.parse('2026-12-28T12:00:00Z');
const channel=YOUTUBE_CHANNELS[0], videoId='aBcDeF123_-';
const entry=(id=videoId, date=now-3600000, owner=channel.channelId)=>`<entry><yt:videoId>${id}</yt:videoId><yt:channelId>${owner}</yt:channelId><title>Test &amp; Titel</title><published>${new Date(date).toISOString()}</published><media:group><media:description>Beschreibung</media:description><media:thumbnail url="https://i.ytimg.com/vi/${id}/hqdefault.jpg"/></media:group></entry>`;
const feed=(entries=entry(),id=channel.channelId.slice(2))=>`<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom"><yt:channelId>${id}</yt:channelId><title>Topfvollgold</title>${entries}</feed>`;

test('All 18 channel IDs are unique and canonical',()=>{
  assert.equal(YOUTUBE_CHANNELS.length,18);
  assert.equal(new Set(YOUTUBE_CHANNELS.map(c=>c.channelId)).size,18);
  assert.ok(YOUTUBE_CHANNELS.every(c=>/^UC[A-Za-z0-9_-]{22}$/.test(c.channelId)));
});
test('Atom normalizes title, official artwork and watch URL, keeps duration unknown',()=>{
  const [clip]=parseYouTubeFeed(feed(entry()+entry()+entry('ccccccccccc',now-YOUTUBE_MAX_AGE-1)+entry('ddddddddddd',now+3600000)+entry('eeeeeeeeeee',now,YOUTUBE_CHANNELS[1].channelId)),channel,now);
  assert.equal(clip.title,'Test & Titel');
  assert.equal(clip.format,'youtube');
  assert.equal(clip.duration,null);
  assert.equal(clip.pageUrl,'https://www.youtube.com/watch?v='+videoId);
  assert.equal(clip.thumbnail,'https://i.ytimg.com/vi/'+videoId+'/hqdefault.jpg');
  assert.equal(parseYouTubeFeed(feed(entry()+entry()),channel,now).length,1);
});
test('Wrong channel, malformed XML and generic empty feed fail, legitimate empty feed succeeds',()=>{
  for(const xml of [feed(entry(),'wrong'),'<feed>', '<feed><title>YouTube video feed</title></feed>','<!DOCTYPE feed><feed/>']) assert.throws(()=>parseYouTubeFeed(xml,channel,now));
  assert.deepEqual(parseYouTubeFeed(feed(''),channel,now),[]);
});
test('Provider calls advertised Atom URL, not generic XML endpoint',async()=>{
  const provider=youtubeProvider(channel,async url=>{
    assert.equal(url,'https://www.youtube.com/feeds/videos.xml?channel_id='+channel.channelId);
    return new Response(feed());
  });
  assert.equal((await provider.discover(now)).length,1);
});
test('Ranking mixes independent editorial uploads with news and diversifies channels',()=>{
  const yt=parseYouTubeFeed(feed(),channel,now)[0];
  const news={id:'n',url:'https://example.org/n.mp4',format:'mp4',title:'News',source:'ZDF',publishedAt:now};
  const uploads=[yt,{...yt,id:'y2',videoId:'22222222222',publishedAt:now-7200000},{...yt,id:'y3',videoId:'33333333333',channelId:YOUTUBE_CHANNELS[1].channelId,publishedAt:now-10800000}];
  const ranked=rankClips([news,...uploads,yt],[],now);
  assert.deepEqual(ranked.map(c=>c.id),['n',yt.id,'y3','y2']);assert.equal(ranked[1].eventId,null);
});
test('Failed YouTube source serves cache up to its own age limit',async()=>{
  let clock=now, broken=false;
  const provider={name:'YouTube test',async discover(){if(broken) throw Error('offline');return parseYouTubeFeed(feed(),channel,now);}};
  const service=createClipsService({newsProviders:[],clipProviders:[provider],clock:()=>clock,refreshMs:1});
  assert.equal((await service.refresh()).clips.length,1);
  broken=true;clock+=72*3600000;
  assert.equal((await service.refresh()).providers[0].status,'stale');
  clock=now+YOUTUBE_MAX_AGE;
  assert.equal((await service.refresh()).clips.length,0);
});
test('YouTube thumbnail uses only its official image, never the watch page',async()=>{
  const clip=parseYouTubeFeed(feed(),channel,now)[0];
  let calls=0;
  const service=createThumbnailService({fetcher:async url=>{
    calls++;assert.equal(url,clip.thumbnail);
    return new Response(null,{status:404});
  }});
  assert.equal(await service.get(clip),null);assert.equal(calls,1);
});
