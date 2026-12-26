import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Hls from 'hls.js';
import './style.scss';

const channels = [
  { name: 'Das Erste', url: 'https://daserste-live.ard-mcdn.de/daserste/live/hls/de/master.m3u8' },
  { name: 'ZDF', url: 'https://zdf-hls-15.akamaized.net/hls/live/2016498/de/veryhigh/master.m3u8' },
  { name: 'ARTE', url: 'https://artesimulcast.akamaized.net/hls/live/2030993/artelive_de/master.m3u8' },
  { name: '3sat', url: 'https://zdf-hls-18.akamaized.net/hls/live/2016501/dach/veryhigh/master.m3u8' }
];

// Illustrative programme guide only; replace with a real EPG provider.
const epg = channels.map((channel) =>
  Array.from({ length: 5 }, (_, i) => ({
    title: ['Aktuelles Programm', 'Dokumentation', 'Nachrichten', 'Kulturmagazin', 'Spielfilm'][i],
    description: `Beispiel-Programminformation für ${channel.name}. Keine echten EPG-Daten.`,
    start: new Date(Date.now() + (i * 60 - 20) * 60000),
    end: new Date(Date.now() + (i * 60 + 40) * 60000)
  }))
);
const wrap = (index: number) => (index + channels.length) % channels.length;
const time = (date: Date) => date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

function Player({ index, preview = false }: { index: number; preview?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const video = ref.current!;
    let hls: Hls | undefined;
    setError('');
    video.muted = preview;
    const play = () => video.play().catch(() => {
      if (!preview) setError('Zum Starten auf das Bild klicken.');
    });
    const fail = () => setError('Stream momentan nicht verfügbar.');
    video.addEventListener('error', fail);

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = channels[index].url;
      video.addEventListener('loadedmetadata', play);
    } else if (Hls.isSupported()) {
      hls = new Hls();
      hls.loadSource(channels[index].url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, play);
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) fail();
      });
    } else {
      fail();
    }

    return () => {
      hls?.destroy();
      video.removeEventListener('error', fail);
      video.removeEventListener('loadedmetadata', play);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [index, preview]);

  return (
    <div className={'player ' + (preview ? 'preview' : 'main')}>
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={preview}
        onClick={() => {
          if (!preview) ref.current?.play().then(() => setError('')).catch(() => {});
        }}
      />
      {error && (
        <button className="error" onClick={() => ref.current?.play().then(() => setError('')).catch(() => {})}>
          {error}
        </button>
      )}
    </div>
  );
}

function App() {
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState(0);
  const move = (delta: number) => {
    setSelected(wrap((open ? selected : active) + delta));
    setSlot(0);
    setOpen(true);
  };
  const commit = () => {
    setActive(selected);
    setOpen(false);
    setSlot(0);
  };

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(event.key)) return;
      event.preventDefault();
      switch (event.key) {
        case 'ArrowUp': move(1); break;
        case 'ArrowDown': move(-1); break;
        case 'ArrowRight':
          if (open) setSlot((value) => Math.min(value + 1, epg[selected].length - 1));
          else { setSelected(active); setSlot(0); setOpen(true); }
          break;
        case 'ArrowLeft':
          if (open) setSlot((value) => Math.max(0, value - 1));
          break;
        case 'Enter':
          if (open) commit();
          else { setSelected(active); setSlot(0); setOpen(true); }
          break;
        case 'Escape': setOpen(false); break;
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active, selected, open]);

  const programme = epg[selected][slot];
  return (
    <main>
      <Player index={active} />
      <div className="station">LIVE · {channels[active].name}</div>
      {open && (
        <section className="overlay">
          <nav>
            <small>SENDER</small>
            {channels.map((channel, index) => (
              <button
                key={channel.name}
                className={selected === index ? 'selected' : ''}
                onClick={() => { setSelected(index); setSlot(0); }}
                onDoubleClick={() => { setActive(index); setOpen(false); }}
              >
                {String(index + 1).padStart(2, '0')}
                <strong>{channel.name}</strong>
                {active === index && <span>LIVE</span>}
              </button>
            ))}
          </nav>
          <article>
            <small>{slot === 0 ? 'JETZT' : 'DANACH'} · DEMO-EPG</small>
            <h1>{programme.title}</h1>
            <p className="time">{time(programme.start)} – {time(programme.end)}</p>
            <p>{programme.description}</p>
            <div className="timeline">
              {epg[selected].map((entry, index) => (
                <button key={index} className={slot === index ? 'selected' : ''} onClick={() => setSlot(index)}>
                  {time(entry.start)}<br />{entry.title}
                </button>
              ))}
            </div>
            <button onClick={commit}>Sender ansehen ↵</button>
          </article>
          <aside>
            <Player index={selected} preview />
            <small>LIVE-VORSCHAU · STUMM</small>
            <h2>{channels[selected].name}</h2>
          </aside>
        </section>
      )}
      <footer>
        <button onClick={() => move(1)}>↑</button>
        <button onClick={() => move(-1)}>↓</button>
        <span>Sender</span>
        <button onClick={() => {
          if (!open) { setSelected(active); setSlot(0); setOpen(true); }
          else setSlot((value) => Math.max(0, value - 1));
        }}>←</button>
        <button onClick={() => {
          if (!open) { setSelected(active); setSlot(0); setOpen(true); }
          else setSlot((value) => Math.min(value + 1, 4));
        }}>→</button>
        <span>Programm</span>
        <button onClick={() => open ? commit() : (setSelected(active), setSlot(0), setOpen(true))}>OK</button>
        <button onClick={() => setOpen(false)}>Esc</button>
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
