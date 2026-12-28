import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Hls from 'hls.js';
import './style.scss';
import { ClipsGrid } from './clips/ClipsGrid';
import { moveClip, type Direction } from './clips/navigation';
import { useClips } from './clips/useClips';
import type { Clip } from './clips/types';
import { playAutomatically } from './player/autoplay';

import { channels, wrapChannel } from './player/channels';

import { useEpg } from './epg/useEpg';
import { futureProgrammes, isCurrent, programmeTime, programmeProgress } from './epg/model';

function Player({ url, format = 'hls', preview = false, onEnded, retrySignal = 0 }: {
  url: string; format?: 'hls' | 'mp4'; preview?: boolean; onEnded?: () => void; retrySignal?: number;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(preview);
  const retry = useRef<() => void>(() => {});

  useEffect(() => {
    const video = ref.current!;
    let hls: Hls | undefined;
    let disposed = false;
    let attempt = 0;
    setError('');
    video.muted = preview;
    setMuted(preview);

    // Try sound first (e.g. managed TV browsers); if prohibited, start muted
    // without demanding a click. A remote-control gesture enables sound.
    const play = async (enableSound = false) => {
      const current = ++attempt;
      if (enableSound && !preview) video.muted = false;
      const result = await playAutomatically(video, () => !disposed && current === attempt);
      if (result === 'playing') { setMuted(video.muted); setError(''); }
      else if (result === 'failed') { setMuted(video.muted); setError('Wiedergabe momentan nicht verfügbar.'); }
    };
    const begin = () => { void play(); };
    const unlock = () => { if (!preview && video.muted) void play(true); };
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

  return (
    <div className={'player ' + (preview ? 'preview' : 'main')}>
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        onEnded={onEnded}
        onClick={() => {
          if (!preview) retry.current();
        }}
      />
      {!preview && muted && !error && <button className="sound-hint" onClick={() => retry.current()}>Ton einschalten</button>}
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
  const timelineRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState(0);
  const [mode, setMode] = useState<'live' | 'clips'>('live');
  const [tabFocus, setTabFocus] = useState(false);
  const [clipIndex, setClipIndex] = useState(0);
  const [focusedClipId, setFocusedClipId] = useState<string | null>(null);
  const [playingClip, setPlayingClip] = useState<Clip | null>(null);
  const [retrySignal, setRetrySignal] = useState(0);
  const [playSequence, setPlaySequence] = useState(0);
  const { feed, loading, error } = useClips(open && mode === 'clips');
  const epg = useEpg(open && mode === 'live');
  const schedule = epg.feed?.channels[channels[selected].name];
  const programmes = futureProgrammes(schedule?.programmes ?? [],epg.now);
  const programmeIndex = Math.min(slot,Math.max(0,programmes.length-1));
  const programme = programmes[programmeIndex];
  const currentProgramme = !!programme && isCurrent(programme,epg.now);
  const clips = feed?.clips ?? [];
  const identityIndex = clips.findIndex(c => c.id === focusedClipId);
  const currentIndex = identityIndex >= 0 ? identityIndex : Math.max(0, Math.min(clipIndex, clips.length - 1));
  const move = (delta: number) => {
    setSelected(wrapChannel((open ? selected : active) + delta));
    setSlot(0);
    setOpen(true);
  };
  const commit = () => {
    setActive(selected);
    setPlayingClip(null);
    setOpen(false);
    setSlot(0);
    setTabFocus(false);
  };
  const playClip = (clip: Clip) => {
    setPlayingClip(clip);
    setPlaySequence(value => value + 1);
    setClipIndex(Math.max(0, clips.findIndex(item => item.id === clip.id)));
    setFocusedClipId(clip.id);
    setOpen(false);
    setTabFocus(false);
    setRetrySignal(value => value + 1);
  };
  const openMenu = () => {
    setSelected(active);
    setSlot(0);
    setOpen(true);
    setTabFocus(false);
  };
  const chooseMode = (next: 'live' | 'clips') => {
    setMode(next);
    if (!open) { setSelected(active); setSlot(0); }
    setOpen(true);
    setTabFocus(false);
  };

  function handleKey(key: string) {
    if (key === '1' || key === '2') { chooseMode(key === '1' ? 'live' : 'clips'); return; }
    if (key === 'Escape' || key === 'Backspace' || key === 'GoBack' || key === 'BrowserBack') {
      if (open) { setOpen(false); setTabFocus(false); }
      else if (playingClip) openMenu();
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
      case 'ArrowRight': setSlot(Math.min(programmeIndex + 1, Math.max(0, programmes.length - 1))); break;
      case 'ArrowLeft':
        if (programmeIndex === 0) setTabFocus(true);
        else setSlot(programmeIndex - 1);
        break;
      case 'Enter': commit(); break;
    }
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Backspace', 'GoBack', 'BrowserBack', 'Tab', '1', '2'].includes(event.key)) return;
      event.preventDefault();
      if (['Enter', '1', '2'].includes(event.key) && event.repeat) return;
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

  useEffect(() => {
    if (slot !== programmeIndex) setSlot(programmeIndex);
  }, [slot, programmeIndex]);
  useEffect(() => {
    const timeline = timelineRef.current;
    const item = timeline?.querySelector<HTMLElement>('[data-programme-selected="true"]');
    if (!timeline || !item) return;
    const bounds = timeline.getBoundingClientRect(), row = item.getBoundingClientRect();
    if (row.left < bounds.left) timeline.scrollLeft -= bounds.left - row.left;
    else if (row.right > bounds.right) timeline.scrollLeft += row.right - bounds.right;
  }, [programmeIndex, programme?.start, mode, open, selected]);
  return (
    <main>
      <Player key={playingClip ? 'clip-' + playSequence : 'live'} url={playingClip?.url ?? channels[active].url} format={playingClip?.format ?? 'hls'} retrySignal={retrySignal}
        onEnded={playingClip ? () => { setOpen(true); setMode('clips'); setTabFocus(false); } : undefined} />
      <div className="station">{playingClip ? playingClip.source + ' · ' + playingClip.title : 'LIVE · ' + channels[active].name}</div>
      {open && (
        <section className={'overlay ' + (mode === 'clips' ? 'clips-overlay' : '')}>
          <div className="mode-tabs" role="tablist" aria-label="Ansicht">
            <button role="tab" aria-keyshortcuts="1" aria-selected={mode === 'live'} className={(mode === 'live' ? 'active-tab ' : '') + (mode === 'live' && tabFocus ? 'selected' : '')} onClick={() => chooseMode('live')}><kbd>1</kbd> Sender</button>
            <button role="tab" aria-keyshortcuts="2" aria-selected={mode === 'clips'} className={(mode === 'clips' ? 'active-tab ' : '') + (mode === 'clips' && tabFocus ? 'selected' : '')} onClick={() => chooseMode('clips')}><kbd>2</kbd> Clips</button>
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
                onClick={() => { setSelected(index); setSlot(0); }}
                onDoubleClick={() => { setActive(index); setPlayingClip(null); setOpen(false); }}
              >
                {String(index + 1).padStart(2, '0')}
                <strong>{channel.name}</strong>
                {active === index && !playingClip && <span>LIVE</span>}
              </button>
            ))}
            </div>
          </nav>
          <article className="programme-guide">
            {programme ? <>
              <small>{currentProgramme ? 'JETZT' : 'DANACH'}{schedule?.status === 'stale' || epg.error ? ' · GESPEICHERT' : ''}</small>
              <h1>{programme.title}</h1>
              {programme.subtitle && <p className="programme-subtitle">{programme.subtitle}</p>}
              <p className="time">{programmeTime(programme.start,epg.now)} – {programmeTime(programme.end,programme.start)}</p>
              {currentProgramme && <progress className="programme-progress" aria-label="Sendungsfortschritt" value={programmeProgress(programme,epg.now)} max={100}/>}
              {programme.description && <p className="programme-description">{programme.description}</p>}
              <div className="timeline" ref={timelineRef}>
                {programmes.map((entry, index) => (
                  <button key={entry.start} data-programme-selected={programmeIndex === index} className={programmeIndex === index && !tabFocus ? 'selected' : ''} onClick={() => setSlot(index)}>
                    {programmeTime(entry.start,epg.now)}<br />{entry.title}
                  </button>
                ))}
              </div>
            </> : <>
              <small>PROGRAMM</small>
              <h1>{channels[selected].name}</h1>
              <p role="status">{(epg.loading && !epg.feed) || epg.feed?.refreshing ? 'Programmdaten werden geladen …' : 'Keine Programmdaten verfügbar.'}</p>
            </>}
            <button onClick={commit}>Sender ansehen ↵</button>
          </article>
          <aside>
            <Player url={channels[selected].url} preview />
            <small>LIVE-VORSCHAU · STUMM</small>
            <h2>{channels[selected].name}</h2>
          </aside>
          </>}
        </section>
      )}
      <footer>
        {(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const).map((key,i) =>
          <button key={key} aria-label={key} onClick={() => handleKey(key)}>{['↑','↓','←','→'][i]}</button>)}
        <span>{mode === 'live' ? 'Sender / Programm' : 'Clips'}</span>
        <button onClick={() => handleKey('Enter')}>OK</button>
        <button onClick={() => handleKey('Escape')}>Esc</button>
        {open && <span>{tabFocus ? '← → Modus · ↓ Auswahl' : mode === 'live' ? '← am Programmanfang: Modus' : '↑ über der ersten Reihe: Modus'}</span>}
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);

