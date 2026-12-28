import { useEffect, useState } from 'react';
import type { ClipsFeed } from './types';

export function useClips(enabled: boolean) {
  const [feed, setFeed] = useState<ClipsFeed | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let controller: AbortController | undefined;
    async function refresh() {
      if (controller) return;
      controller = new AbortController();
      setLoading(true);
      try {
        const response = await fetch('/api/clips', { signal: controller.signal });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data: ClipsFeed = await response.json();
        if (!Array.isArray(data.clips)) throw new Error('Invalid clips feed');
        if (!disposed) { setFeed(data); setError(''); }
      } catch {
        if (!disposed) setError('Clips konnten nicht aktualisiert werden.');
      } finally {
        controller = undefined;
        if (!disposed) setLoading(false);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5 * 60000);
    return () => { disposed = true; controller?.abort(); window.clearInterval(timer); };
  }, [enabled]);
  return { feed, loading, error };
}
