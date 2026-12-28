import { useState } from 'react';
import type { Clip } from './types';

export function ClipThumbnail({clip}: {clip: Clip}) {
  const [failed, setFailed] = useState(false);
  const [frameReady, setFrameReady] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);
  if (!failed) return <img
    src={'/api/clips/thumbnail/' + encodeURIComponent(clip.id)}
    alt="" loading="lazy" decoding="async" onError={() => setFailed(true)}
  />;
  // Only for visible MP4 cards whose image request failed: show an actual
  // paused frame of the same clip, never an unrelated stock image.
  if (clip.format === 'mp4' && !frameFailed) return <video
    className={frameReady ? 'thumbnail-frame ready' : 'thumbnail-frame'}
    src={clip.url} muted playsInline preload="metadata" aria-hidden="true"
    onLoadedMetadata={event => {
      const video = event.currentTarget;
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 1) video.currentTime = Math.min(2,duration/2);
    }}
    onLoadedData={event => { if (!event.currentTarget.seeking) setFrameReady(true); }}
    onSeeked={event => { event.currentTarget.pause(); setFrameReady(true); }}
    onError={() => setFrameFailed(true)}
  />;
  return null;
}
