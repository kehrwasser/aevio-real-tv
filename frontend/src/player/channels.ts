export type Channel = { name: string; url: string; group: 'public' | 'private' };

// Broadcaster/CDN endpoints, not IPTV restreams. Playback is direct from the
// viewer's browser; broadcaster geo-restrictions and access controls still apply.
export const channels: readonly Channel[] = [
  { name: 'Das Erste', url: 'https://daserste-live.ard-mcdn.de/daserste/live/hls/de/master.m3u8', group: 'public' },
  { name: 'ZDF', url: 'https://zdf-hls-15.akamaized.net/hls/live/2016498/de/veryhigh/master.m3u8', group: 'public' },
  { name: 'ARTE', url: 'https://artesimulcast.akamaized.net/hls/live/2030993/artelive_de/master.m3u8', group: 'public' },
  { name: '3sat', url: 'https://zdf-hls-18.akamaized.net/hls/live/2016501/dach/veryhigh/master.m3u8', group: 'public' },
  { name: 'NDR Hamburg', url: 'https://mcdn.ndr.de/ndr/hls/ndr_fs/ndr_hh/master.m3u8', group: 'public' },
  { name: 'WDR', url: 'https://mcdn.wdr.de/wdr/wdrfs/de/master.m3u8', group: 'public' },
  { name: 'BR Süd', url: 'https://mcdn.br.de/br/fs/bfs_sued/hls/de/master.m3u8', group: 'public' },
  { name: 'MDR Sachsen', url: 'https://mdrtvsnhls.akamaized.net/hls/live/2016928/mdrtvsn/master.m3u8', group: 'public' },
  { name: 'SWR Baden-Württemberg', url: 'https://swrbwd-hls.akamaized.net/hls/live/2018672/swrbwd/master.m3u8', group: 'public' },
  { name: 'hr', url: 'https://hrhlsde.akamaized.net/hls/live/2024526/hrhlsde/master.m3u8', group: 'public' },
  { name: 'rbb Berlin', url: 'https://rbb-hls-berlin.akamaized.net/hls/live/2017824/rbb_berlin/master.m3u8', group: 'public' },
  { name: 'SR', url: 'https://srfs.akamaized.net/hls/live/689649/srfsgeo/index.m3u8', group: 'public' },
  { name: 'Radio Bremen', url: 'https://rbhlslive.akamaized.net/hls/live/2020435/rbfs/master.m3u8', group: 'public' },
  { name: 'KiKA', url: 'https://kikageohls.akamaized.net/hls/live/2022693/livetvkika_de/master.m3u8', group: 'public' },
  { name: 'phoenix', url: 'https://zdf-hls-19.akamaized.net/hls/live/2016502/de/veryhigh/master.m3u8', group: 'public' },
  { name: 'Neo', url: 'https://zdf-hls-16.akamaized.net/hls/live/2016499/de/veryhigh/master.m3u8', group: 'public' },
  { name: 'Info', url: 'https://zdf-hls-17.akamaized.net/hls/live/2016500/de/veryhigh/master.m3u8', group: 'public' },
  { name: 'Deutsche Welle', url: 'https://dwamdstream111.akamaized.net/hls/live/2017972/dwstream111/index.m3u8', group: 'public' },
  { name: 'WELT', url: 'https://w-live2weltcms.akamaized.net/hls/live/2041019/Welt-LivePGM/index.m3u8', group: 'private' },
  { name: 'N24 Doku', url: 'https://w-n24doku2weltcms.akamaized.net/hls/live/2106400/N24Doku-SES/master.m3u8', group: 'private' },
  { name: 'SPORT1', url: 'https://sport1-is-2.akamaized.net/live/hls/de/com/sport1/com.sport1.sport1.m3u8', group: 'private' },
  { name: 'DELUXE MUSIC', url: 'https://sdn-global-live-streaming-packager-cache.3qsdn.com/13456/13456_264_live.m3u8', group: 'private' },
];

export const wrapChannel = (index: number) => (index % channels.length + channels.length) % channels.length;
