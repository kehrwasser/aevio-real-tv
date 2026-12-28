import { fetchData, normalizeClip } from '../model.mjs';
export const TAGESSCHAU_URL = 'https://www.tagesschau.de/api2u/homepage';

export function parseTagesschau(payload, now = Date.now()) {
  if (!Array.isArray(payload?.news)) throw new Error('Invalid Tagesschau response');
  const clips = new Map();
  function add(video, article) {
    if (!video?.streams) return;
    const tracking = (video.tracking || []).find(x => x.length != null);
    const clip = normalizeClip({
      title: /\.(mxf|mp4)$/i.test(video.title || '') ? article.title : video.title || article.title,
      description: [article.title, ...(video.tags || []).map(x => x.tag)].filter(Boolean).join(' '),
      source: 'Tagesschau', topic: 'Nachrichten',
      url: video.streams.h264xl || video.streams.h264m || video.streams.h264s || video.streams.adaptivestreaming,
      publishedAt: Date.parse(video.date || article.date), duration: video.duration ?? tracking?.length,
      thumbnail: video.teaserImage?.imageVariants?.['16x9-640'],
      pageUrl: video.shareURL || tracking?.c5?.replace(/^p5,/, '') || article.shareURL || article.detailsweb
    }, now);
    if (clip && !clips.has(clip.id)) clips.set(clip.id, clip);
  }
  for (const article of [...payload.news, ...(payload.regional || [])]) {
    add(article, article);
    // Prefer editorially titled embedded clips over raw vertical-clip filenames.
    for (const block of article.content || []) add(block.video, article);
    add(article.video, article);
  }
  return [...clips.values()];
}
export function tagesschauProvider(fetcher = fetch) {
  return { name: 'Tagesschau API', async discover(now) {
    return parseTagesschau(await (await fetchData(fetcher, TAGESSCHAU_URL)).json(), now);
  }};
}
