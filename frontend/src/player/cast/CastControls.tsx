import type {CastKind,CastMedia} from './types';
import type {useCasting} from './useCasting';
export function CastControls({casting,media}:{casting:ReturnType<typeof useCasting>;media:CastMedia|null}){
  const {connection,message,castAvailable,airplayAvailable,toggle}=casting;
  const buttons:{kind:CastKind;label:string;available:boolean}[]=[
    {kind:'chromecast',label:'Chromecast',available:castAvailable==='ready'},
    {kind:'airplay',label:'Apple TV',available:airplayAvailable}
  ];
  return <div className="cast-controls">
    {(message || connection)&&<span className="cast-status" role="status">{message || (connection?.busy?'TV-Verbindung …': 'TV · '+connection?.media?.title)}</span>}
    {buttons.map(({kind,label,available})=>{
      const active=connection?.kind===kind;
      const disabled=!active && (!available || !!connection || !media);
      return <button key={kind} type="button" className={'cast-button'+(active?' casting':'')} aria-label={label} aria-pressed={active} disabled={disabled}
        title={active?label+' trennen':!available?label+' nicht verfügbar':!media?'Für diesen Inhalt nicht verfügbar':label+' verbinden'} onClick={event=>{event.currentTarget.blur();toggle(kind,media);}}>
        {kind==='chromecast'?<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 9V5h18v14h-8M3 13a6 6 0 0 1 6 6M3 17a2 2 0 0 1 2 2"/></svg>:
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M7 17H3V5h18v12h-4M7 21l5-6 5 6z"/></svg>}
        <span>{label}</span>
      </button>;
    })}
  </div>;
}
