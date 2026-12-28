import { defineConfig } from 'vite';
import { clipsMiddleware, createClipsService, startRefresh } from './server/clips/service.mjs';
import { createSqliteCache } from './server/clips/cache.mjs';
import { thumbnailMiddleware } from './server/clips/thumbnails.mjs';

function mount(server) {
  const cache = createSqliteCache();
  const service = createClipsService({ cache });
  const stop = startRefresh(service);
  server.middlewares.use(thumbnailMiddleware(service));
  server.middlewares.use(clipsMiddleware(service));
  // Stop polling on shutdown; an in-flight refresh can finish before closing the DB.
  server.httpServer?.once('close', () => {
    stop();
    void service.refresh().catch(() => {}).finally(() => cache.close());
  });
}
export default defineConfig({
  plugins: [{ name: 'aevio-clips', configureServer: mount, configurePreviewServer: mount }]
});
