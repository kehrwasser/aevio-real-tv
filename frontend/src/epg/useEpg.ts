import { useEffect, useState } from 'react';
import type { EpgFeed } from './model';

export function useEpg(enabled: boolean) {
  const [feed, setFeed] = useState<EpgFeed | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let controller: AbortController | undefined;
    let poll: number | undefined;
    async function refresh() {
      if (controller) return;
      controller = new AbortController();
      setLoading(true);
      let delay=60000;
      try {
        const response = await fetch('/api/epg', {signal:controller.signal});
        if (!response.ok) throw Error('HTTP '+response.status);
        const data: EpgFeed = await response.json();
        if (!data.channels || typeof data.channels !== 'object' || Array.isArray(data.channels)) throw Error('Invalid EPG');
        if (data.refreshing) delay=3000;
        if (!disposed) {setFeed(data);setError(false);}
      } catch {
        if (!disposed) setError(true);
      } finally {
        controller=undefined;
        if (!disposed) {setLoading(false);poll=window.setTimeout(refresh,delay);}
      }
    }
    setNow(Date.now());
    void refresh();
    // Read the backend cache frequently during initial import, then continue
    // polling without asking the external provider to fetch again.
    const tick=window.setInterval(()=>setNow(Date.now()),15000);
    return ()=>{disposed=true;controller?.abort();window.clearTimeout(poll);window.clearInterval(tick);};
  }, [enabled]);
  return {feed,loading,error,now};
}
