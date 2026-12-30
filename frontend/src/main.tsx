import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Hls from 'hls.js';
import './style.scss';
import { ClipsGrid } from './clips/ClipsGrid';
import { moveClip, type Direction } from './clips/navigation';
import { useClips } from './clips/useClips';
import type { Clip } from './clips/types';
import { playAutomatically } from './player/autoplay';
import { YouTubePlayer } from './player/YouTubePlayer';
import { useCasting } from './player/cast/useCasting';
import { CastControls } from './player/cast/CastControls';
import type { CastMedia } from './player/cast/types';

import { channels, wrapChannel } from './player/channels';

import { useEpg } from './epg/useEpg';
import { nowAndNext } from './epg/model';
import { ProgrammeGuide } from './epg/ProgrammeGuide';

function Player({ url, format = 'hls', preview = false, forcedMute = false, onEnded, retrySignal = 0 }: {
  url: string; format?: 'hls' | 'mp4'; preview?: boolean; forcedMute?: boolean; onEnded?: () => void; retrySignal?: number;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(preview || forcedMute);
  const mustMute = useRef(preview || forcedMute);
  mustMute.current = preview || forcedMute;
  const wasForced = useRef(false);
  const retry = useRef<() => void>(() => {});

  useEffect(() => {
    const video = ref.current!;
    video.setAttribute('x-webkit-airplay', 'deny');
    let hls: Hls | undefined;
    let disposed = false;
    let attempt = 0;
    setError('');
    video.muted = mustMute.current;
    setMuted(video.muted);

    // Try sound first (e.g. managed TV browsers); if prohibited, start muted
    // without demanding a click. A remote-control gesture enables sound.
    const play = async (enableSound = false) => {
      const current = ++attempt;
      if (mustMute.current) video.muted = true;
      else if (enableSound && !preview) video.muted = false;
      const result = await playAutomatically(video, () => !disposed && current === attempt);
      if (result === 'playing') { setMuted(video.muted); setError(''); }
      else if (result === 'failed') { setMuted(video.muted); setError('Wiedergabe momentan nicht verfügbar.'); }
    };
    const begin = () => { void play(); };
    const unlock = () => { if (!preview && !mustMute.current && video.muted) void play(true); };
    const fail = () => { if (!disposed) setError('Stream momentan nicht verfügbar.'); };
    retry.current = () => { void play(true); };
    video.addEventListener('error', fail);
    if (!preview) {
      window.addEventListener('keydown', unlock, true);
      window.addEventListener('pointerdown', unlock, true);
    }

    if (format === 'mp4' || video.canPlayType('application/vnd.apple.mpegurl')) {
      video.addEventListener('loadedmetadata', begin);
      video.src = url;
    } else if (Hls.isSupported()) {
      hls = new Hls();
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, begin);
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) fail();
      });
    } else {
      fail();
    }

    return () => {
      disposed = true;
      hls?.destroy();
      retry.current = () => {};
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('pointerdown', unlock, true);
      video.removeEventListener('error', fail);
      video.removeEventListener('loadedmetadata', begin);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [url, format, preview]);
  useEffect(() => {
    if (retrySignal && !preview) retry.current();
  }, [retrySignal, preview]);

  useEffect(() => {
    if (forcedMute) {
      if (ref.current) ref.current.muted = true;
      setMuted(true);
    } else if (wasForced.current && !preview) retry.current();
    wasForced.current = forcedMute;
  }, [forcedMute, preview]);

  return (
    <div className={'player ' + (preview ? 'preview' : 'main')}>
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted || forcedMute}
        disableRemotePlayback
        onEnded={onEnded}
        onClick={() => {
          if (!preview) retry.current();
        }}
      />
      {!preview && !forcedMute && muted && !error && <button className="sound-hint" onClick={() => retry.current()}>Ton einschalten</button>}
      {error && (
        <button className="error" onClick={() => retry.current()}>
          {error}
        </button>
      )}
    </div>
  );
}

function App() {
  const channelListRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [mode, setMode] = useState<'live' | 'clips'>('live');
  const [tabFocus, setTabFocus] = useState(false);
  const [clipIndex, setClipIndex] = useState(0);
  const [focusedClipId, setFocusedClipId] = useState<string | null>(null);
  const [playingClip, setPlayingClip] = useState<Clip | null>(null);
  const [retrySignal, setRetrySignal] = useState(0);
  const [playSequence, setPlaySequence] = useState(0);
  const casting = useCasting();
  const remote = casting.connection?.media;
  const navigationChannel = remote?.channelIndex ?? active;
  const channelMedia = (index:number):CastMedia => ({url:channels[index].url,title:channels[index].name,format:'hls',live:true,channelIndex:index});
  const clipMedia = (clip:Clip):CastMedia|null => clip.format === 'youtube' ? null : ({url:clip.url,title:clip.title,format:clip.format,live:false});
  const localMedia = playingClip ? clipMedia(playingClip) : channelMedia(active);
  const { feed, loading, error } = useClips(open && mode === 'clips');
  const epg = useEpg(open && mode === 'live');
  const schedule = epg.feed?.channels[channels[selected].name];
  const {current: programme, next: nextProgramme} = nowAndNext(schedule?.programmes ?? [],epg.now);
  const clips = feed?.clips ?? [];
  const identityIndex = clips.findIndex(c => c.id === focusedClipId);
  const currentIndex = identityIndex >= 0 ? identityIndex : Math.max(0, Math.min(clipIndex, clips.length - 1));
  const move = (delta: number) => {
    setSelected(wrapChannel((open ? selected : navigationChannel) + delta));
    setDescriptionExpanded(false);
    setOpen(true);
  };
  const closeMenu = () => {
    setOpen(false);
    setTabFocus(false);
    setDescriptionExpanded(false);
  };
  const commit = (index = selected) => {
    if (casting.connection) {
      void casting.tune(channelMedia(index)).then(ok=>{if(ok) closeMenu();});
      return;
    }
    setActive(index);
    setPlayingClip(null);
    closeMenu();
  };
  const playClip = (clip: Clip) => {
    if (casting.connection) {
      void casting.tune(clipMedia(clip)).then(ok=>{
        if(ok){setClipIndex(Math.max(0,clips.findIndex(item=>item.id===clip.id)));setFocusedClipId(clip.id);closeMenu();}
      });
      return;
    }
    setPlayingClip(clip);
    setPlaySequence(value => value + 1);
    setClipIndex(Math.max(0, clips.findIndex(item => item.id === clip.id)));
    setFocusedClipId(clip.id);
    closeMenu();
    setRetrySignal(value => value + 1);
  };
  const openMenu = () => {
    setSelected(navigationChannel);
    setDescriptionExpanded(false);
    setOpen(true);
    setTabFocus(false);
  };
  const chooseMode = (next: 'live' | 'clips') => {
    setMode(next);
    setDescriptionExpanded(false);
    if (!open) { setSelected(navigationChannel); setDescriptionExpanded(false); }
    setOpen(true);
    setTabFocus(false);
  };

  function handleKey(key: string) {
    if (key === '1' || key === '2') { chooseMode(key === '1' ? 'live' : 'clips'); return; }
    if (key === 'Escape' || key === 'Backspace' || key === 'GoBack' || key === 'BrowserBack') {
      if (open) closeMenu();
      else if (playingClip) openMenu();
      return;
    }
    if (key === 'Info' || key.toLowerCase() === 'i') {
      if (open && mode === 'live' && programme?.description) setDescriptionExpanded(value=>!value);
      return;
    }
    if (!open) {
      if (mode === 'live' && key === 'ArrowUp') move(-1);
      else if (mode === 'live' && key === 'ArrowDown') move(1);
      else if (key === 'Enter' && playingClip) { setRetrySignal(value => value + 1); openMenu(); }
      else openMenu();
      return;
    }
    if (key === 'Tab') { setTabFocus(value => !value); return; }
    if (tabFocus) {
      if (key === 'ArrowLeft') setMode('live');
      else if (key === 'ArrowRight') setMode('clips');
      else if (key === 'ArrowDown' || key === 'Enter') setTabFocus(false);
      return;
    }
    if (mode === 'clips') {
      if (key === 'Enter') {
        if (clips[currentIndex]) playClip(clips[currentIndex]);
        else setTabFocus(true);
      } else if (key.startsWith('Arrow')) {
        const next = moveClip(currentIndex, key as Direction, clips.length);
        if (next < 0) setTabFocus(true);
        else { setClipIndex(next); setFocusedClipId(clips[next]?.id ?? null); }
      }
      return;
    }
    switch (key) {
      case 'ArrowUp': move(-1); break;
      case 'ArrowDown': move(1); break;
      case 'ArrowLeft': setTabFocus(true); break;
      case 'Enter': commit(); break;
    }
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && event.target instanceof Element && event.target.closest('.cast-button')) return;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Backspace', 'GoBack', 'BrowserBack', 'Tab', '1', '2', 'Info', 'i', 'I'].includes(event.key)) return;
      event.preventDefault();
      if (['Enter', '1', '2', 'Info', 'i', 'I'].includes(event.key) && event.repeat) return;
      handleKey(event.key);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  useEffect(() => {
    if (!open || mode !== 'live') return;
    const list = channelListRef.current;
    const item = list?.querySelector<HTMLElement>('[data-channel-selected="true"]');
    if (!list || !item) return;
    // Scroll only the channel list, never the main player or programme guide.
    const bounds = list.getBoundingClientRect();
    const row = item.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop -= bounds.top - row.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [open, mode, selected]);

  useEffect(() => { setDescriptionExpanded(false); }, [selected, programme?.start, mode, open]);
  const youtube = playingClip?.format === 'youtube';
  const clipEnded = () => { setOpen(true); setMode('clips'); setTabFocus(false); };
  return (
    <main>
      {youtube && playingClip ? <YouTubePlayer key={'youtube-'+playSequence} videoId={playingClip.videoId ?? ''} title={playingClip.title} menuOpen={open} onEnded={clipEnded} /> : <Player key={playingClip ? 'clip-' + playSequence : 'live'} url={playingClip?.url ?? channels[active].url} format={playingClip?.format === 'mp4' ? 'mp4' : 'hls'} retrySignal={retrySignal} forcedMute={!!remote}
        onEnded={playingClip && !casting.connection ? clipEnded : undefined} />}
      {!youtube && <div className="station">{playingClip ? playingClip.source + ' · ' + playingClip.title : 'LIVE · ' + channels[active].name}</div>}
      {open && <>
        <div className="overlay-backdrop" onClick={closeMenu} aria-hidden="true"/>
        <section className={'overlay ' + (mode === 'clips' ? 'clips-overlay' : '')}>
          <div className="mode-tabs">
            <div className="mode-tab-list" role="tablist" aria-label="Ansicht">
            <button role="tab" aria-keyshortcuts="1" aria-selected={mode === 'live'} className={(mode === 'live' ? 'active-tab ' : '') + (mode === 'live' && tabFocus ? 'selected' : '')} onClick={() => chooseMode('live')}><kbd>1</kbd> Sender</button>
            <button role="tab" aria-keyshortcuts="2" aria-selected={mode === 'clips'} className={(mode === 'clips' ? 'active-tab ' : '') + (mode === 'clips' && tabFocus ? 'selected' : '')} onClick={() => chooseMode('clips')}><kbd>2</kbd> Clips</button>
            </div>
            <button type="button" className="overlay-close" aria-label="Overlay schließen" onClick={closeMenu}>×</button>
          </div>
          {mode === 'clips' ? <ClipsGrid feed={feed} loading={loading} error={error} index={currentIndex} focused={!tabFocus} onPlay={playClip} /> : <>
          <nav>
            <small>SENDER</small>
            <div className="channel-list" ref={channelListRef}>
            {channels.map((channel, index) => (
              <button
                key={channel.name}
                data-channel-selected={selected === index}
                className={selected === index && !tabFocus ? 'selected' : ''}
                onClick={() => { setSelected(index); setDescriptionExpanded(false); }}
                onDoubleClick={() => commit(index)}
              >
                {String(index + 1).padStart(2, '0')}
                <strong>{channel.name}</strong>
                {(remote ? remote.channelIndex === index : active === index && !playingClip) && <span>{remote ? 'TV' : 'LIVE'}</span>}
              </button>
            ))}
            </div>
          </nav>
          <ProgrammeGuide channel={channels[selected].name} current={programme} next={nextProgramme} now={epg.now}
            cached={schedule?.status === 'stale' || epg.error} loading={Boolean((epg.loading && !epg.feed) || epg.feed?.refreshing)}
            expanded={descriptionExpanded && !!programme?.description} onExpandedChange={setDescriptionExpanded} onTune={()=>commit()}/>
          <aside>
            <Player url={channels[selected].url} preview />
            <small>LIVE-VORSCHAU · STUMM</small>
            <h2>{channels[selected].name}</h2>
          </aside>
          </>}
        </section>
      </>}
      <footer>
        {(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const).map((key,i) =>
          <button key={key} aria-label={key} onClick={() => handleKey(key)}>{['↑','↓','←','→'][i]}</button>)}
        <span>{mode === 'live' ? 'Sender / Programm' : 'Clips'}</span>
        <button onClick={() => handleKey('Enter')}>OK</button>
        <button onClick={() => handleKey('Escape')}>Esc</button>
        {open && <span>{tabFocus ? '← → Modus · ↓ Auswahl' : mode === 'live' ? '← Modus · I Beschreibung' : '↑ über der ersten Reihe: Modus'}</span>}
        <CastControls casting={casting} media={localMedia} />
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);

