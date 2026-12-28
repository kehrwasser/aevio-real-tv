import { useEffect, useRef } from 'react';
import type { Clip, ClipsFeed } from './types';
import { CLIP_COLUMNS } from './navigation';
import { ClipThumbnail } from './ClipThumbnail';

function duration(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function ClipCard({ clip, active, updatedAt, onClick }: { clip: Clip; active: boolean; updatedAt: number; onClick: () => void }) {
  return <button className={'clip-card' + (clip.format === 'youtube' ? ' youtube-card' : '') + (active ? ' selected' : '')} onClick={onClick} data-active={active}>
    <div className="clip-image">
      <ClipThumbnail key={clip.id + '|' + clip.thumbnail + '|' + clip.pageUrl + '|' + updatedAt} clip={clip} />
      {clip.format !== 'youtube' && <span className="clip-source">{clip.source}</span>}
      {clip.duration != null && <span className="clip-duration">{duration(Math.round(clip.duration))}</span>}
    </div>
    <strong>{clip.title}</strong>
    <small>{clip.format === 'youtube' ? 'YouTube · ' : ''}{clip.source} · {new Date(clip.publishedAt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small>
  </button>;
}
export function ClipsGrid({ feed, loading, error, index, focused, onPlay }: {
  feed: ClipsFeed | null; loading: boolean; error: string; index: number; focused: boolean; onPlay: (clip: Clip) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const clips = feed?.clips ?? [];
  const selectedId = clips[index]?.id;
  useEffect(() => {
    if (focused) container.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index, focused, selectedId]);
  const degraded = feed?.providers.some(p => p.status !== 'ok');
  return <div className="clips-content">
    <div className="clips-heading">
      <h1>Aktuelles & Beiträge</h1>
      {feed && <small>{degraded ? 'Einige Quellen nicht erreichbar · ' : ''}Stand {new Date(feed.updatedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</small>}
    </div>
    {error && <p role="status">{error}</p>}
    {!clips.length && <p role="status">{loading ? 'Clips werden geladen …' : 'Keine aktuellen Clips verfügbar.'}</p>}
    <div className="clips-scroll" ref={container}>
      <div className="clips-grid" style={{ gridTemplateColumns: `repeat(${CLIP_COLUMNS}, minmax(0, 1fr))` }}>
        {clips.map((clip,i) => <ClipCard key={clip.id} clip={clip} active={focused && i === index} updatedAt={feed?.updatedAt ?? 0} onClick={() => onPlay(clip)} />)}
      </div>
    </div>
    {focused && clips[index]?.eventTitle && <p className="clip-event">Thema: {clips[index].eventTitle}</p>}
  </div>;
}
