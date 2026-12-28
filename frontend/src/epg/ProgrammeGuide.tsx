import React, { useLayoutEffect, useRef, useState } from 'react';
import { programmeTime, programmeProgress, type Programme } from './model';

type Props = {
  channel: string;
  current?: Programme;
  next?: Programme;
  now: number;
  cached: boolean;
  loading: boolean;
  expanded: boolean;
  onExpandedChange: (value: boolean) => void;
  onTune: () => void;
};

function ProgrammeCard({label, programme, now}: {label: string; programme?: Programme; now: number}) {
  return <div className="programme-card">
    <small>{label}</small>
    {programme ? <>
      <time>{programmeTime(programme.start,now)} – {programmeTime(programme.end,programme.start)}</time>
      <strong title={programme.title}>{programme.title}</strong>
    </> : <strong className="programme-empty">Keine Programmdaten</strong>}
  </div>;
}

export function ProgrammeGuide({channel,current,next,now,cached,loading,expanded,onExpandedChange,onTune}: Props) {
  const detailRef=useRef<HTMLDivElement>(null);
  const descriptionRef=useRef<HTMLParagraphElement>(null);
  const [truncated,setTruncated]=useState(false);
  const description=current?.description || '';
  // Measure the actual CSS-clamped text, not an arbitrary character count.
  useLayoutEffect(()=>{
    const element=descriptionRef.current;
    const detail=detailRef.current;
    if(!element || !detail) return;
    if(expanded) {
      element.style.removeProperty('--fit-lines');
      element.style.removeProperty('max-height');
      return;
    }
    const measure=()=>{
      const style=getComputedStyle(element);
      const lineHeight=parseFloat(style.lineHeight);
      const maxLines=Number(style.getPropertyValue('--description-lines')) || 3;
      const available=detail.getBoundingClientRect().bottom-element.getBoundingClientRect().top;
      const lines=Math.max(0,Math.min(maxLines,Math.floor((available+1)/lineHeight)));
      element.style.setProperty('--fit-lines',String(Math.max(1,lines)));
      element.style.maxHeight=String(lines*lineHeight)+'px';
      setTruncated(element.scrollHeight>element.clientHeight+1);
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(detail);
    return ()=>observer.disconnect();
  },[description,expanded,current?.title,current?.subtitle]);

  return <article className={'programme-guide'+(expanded?' description-expanded':'')}>
    <div className="programme-detail" ref={detailRef}>
      <small>{current?'JETZT':'PROGRAMM'}{cached?' · GESPEICHERT':''}</small>
      <h1 title={current?.title || channel}>{current?.title || channel}</h1>
      {current ? <>
        {current.subtitle && <p className="programme-subtitle" title={current.subtitle}>{current.subtitle}</p>}
        <p className="time">{programmeTime(current.start,now)} – {programmeTime(current.end,current.start)}</p>
        <progress className="programme-progress" aria-label="Sendungsfortschritt" value={programmeProgress(current,now)} max={100}/>
        {description && <p id="programme-description" ref={descriptionRef} className="programme-description">{description}</p>}
      </> : <p role="status">{loading?'Programmdaten werden geladen …':'Keine Programmdaten verfügbar.'}</p>}
    </div>
    {description && (truncated || expanded) && <button className="description-toggle" aria-controls="programme-description" aria-expanded={expanded} onClick={()=>onExpandedChange(!expanded)} title="Info (I)">
      {expanded?'Weniger anzeigen':'Mehr anzeigen'} <span aria-hidden="true">{expanded?'⌃':'⌄'}</span>
    </button>}
    {!expanded && <>
      <div className="programme-cards" aria-label="Jetzt und danach">
        <ProgrammeCard label="JETZT" programme={current} now={now}/>
        <ProgrammeCard label="DANACH" programme={next} now={now}/>
      </div>
      <button className="tune-button" onClick={onTune}>Sender ansehen ↵</button>
    </>}
  </article>;
}
