import { defineConfig } from 'vite';

// Development only. Production is served by Caddy and the same API paths
// are forwarded to the independently running Fastify process.
const proxy = {
  '/api': { target: process.env.AEVIO_API_ORIGIN || 'http://127.0.0.1:3000' }
};
export default defineConfig({server:{proxy},preview:{proxy}});
