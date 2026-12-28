import { useEffect, useRef, useState } from 'react';

interface EmbeddedPlayer {
  playVideo(): void;
  pauseVideo(): void;
  getPlayerState(): number;
  destroy(): void;
}
type PlayerEvent = {target: EmbeddedPlayer; data: number};
interface YouTubeAPI {
  Player: new (element: HTMLElement, options: {events: {
    onReady: (event: PlayerEvent) => void;
    onStateChange: (event: PlayerEvent) => void;
    onError: (event: PlayerEvent) => void;
  }}) => EmbeddedPlayer;
}
const ytWindow = window as Window & {YT?: YouTubeAPI; onYouTubeIframeAPIReady?: () => void};
let apiPromise: Promise<YouTubeAPI> | undefined;
function loadAPI() {
  if (ytWindow.YT?.Player) return Promise.resolve(ytWindow.YT);
  if (!apiPromise) {
    apiPromise = new Promise<YouTubeAPI>((resolve,reject) => {
      const script = document.createElement('script');
      const previous = ytWindow.onYouTubeIframeAPIReady;
      const cleanup = () => { window.clearTimeout(timeout); ytWindow.onYouTubeIframeAPIReady = previous; };
      const fail = () => { cleanup(); script.remove(); reject(new Error('YouTube API unavailable')); };
      const timeout = window.setTimeout(fail,15000);
      ytWindow.onYouTubeIframeAPIReady = () => {
        cleanup();
        if (ytWindow.YT?.Player) resolve(ytWindow.YT);
        else reject(new Error('YouTube API unavailable'));
        previous?.();
      };
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = fail;
      document.head.appendChild(script);
    }).catch(error => { apiPromise = undefined; throw error; });
  }
  return apiPromise;
}

export function YouTubePlayer({videoId,title,menuOpen,onEnded}: {
  videoId: string; title: string; menuOpen: boolean; onEnded: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<EmbeddedPlayer | null>(null);
  const ready = useRef(false);
  const hidden = useRef(menuOpen);
  const resume = useRef(false);
  const ended = useRef(onEnded);
  ended.current = onEnded;
  hidden.current = menuOpen;
  const [error,setError] = useState('');
  useEffect(() => {
    const node = host.current!;
    let disposed = false;
    ready.current = false;
    resume.current = false;
    setError('');
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) { setError('Ungültiges YouTube-Video.'); return; }
    void loadAPI().then(api => {
      if (disposed) return;
      const frame = document.createElement('iframe');
      frame.title = title;
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      const params = new URLSearchParams({enablejsapi:'1', origin:window.location.origin, playsinline:'1', autoplay:'0'});
      frame.src = 'https://www.youtube-nocookie.com/embed/'+videoId+'?'+params;
      node.appendChild(frame);
      player.current = new api.Player(frame,{events:{
        onReady: ({target}) => {
          if (disposed) return;
          ready.current = true;
          if (!hidden.current) target.playVideo();
          else resume.current = true;
        },
        onStateChange: ({target,data}) => {
          if (disposed) return;
          if (data === 0) { resume.current = false; ended.current(); }
          // No playback when an Aevio menu covers the viewing area.
          if (hidden.current && (data === 1 || data === 3)) {
            resume.current = true; target.pauseVideo();
          }
        },
        onError: () => { if (!disposed) setError('Dieses Video ist hier nicht abspielbar.'); }
      }});
    }).catch(() => { if (!disposed) setError('YouTube-Player momentan nicht erreichbar.'); });
    return () => {
      disposed = true; ready.current = false;
      player.current?.destroy(); player.current = null; node.replaceChildren();
    };
  },[videoId,title]);
  useEffect(() => {
    const current = player.current;
    if (!ready.current || !current) return;
    if (menuOpen) {
      const state = current.getPlayerState();
      if (state === 1 || state === 3) { resume.current = true; current.pauseVideo(); }
    } else if (resume.current) { resume.current = false; current.playVideo(); }
  },[menuOpen]);
  return <div className="youtube-player main">
    <div ref={host} className="youtube-frame" style={{visibility:menuOpen?'hidden':'visible'}}/>
    {!menuOpen && <div className="youtube-info">
      {error && <span role="status">{error} </span>}
      <a href={'https://www.youtube.com/watch?v='+encodeURIComponent(videoId)} target="_blank" rel="noopener noreferrer">Auf YouTube ansehen</a>
    </div>}
  </div>;
}
