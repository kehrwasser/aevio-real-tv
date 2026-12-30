# Aevio Real TV

TV-first React / TypeScript / SCSS prototype with a fullscreen HLS live player, a channel browser, muted picture-in-picture preview and a modular short-video feed.

## Start with Docker Compose

Requires Docker Engine/Desktop and Docker Compose v2.

```bash
docker compose up -d --build --wait
```

Open **http://localhost:8080** (or the Docker host's LAN IP on a TV). Only the frontend port is published. Video playback stays direct from the broadcaster to the device.

```bash
docker compose ps
docker compose logs -f
docker compose down
```

`down` preserves the SQLite volume; `down --volumes` deletes it. Copy `.env.example` to `.env` for custom host binding, port and log level.

## Architecture

```text
TV/browser
  │ HTTP (port 8080)
  ▼
frontend (Caddy, static React/Vite build)
  │ /api/* and /readyz
  ▼
backend (Fastify, Node.js 24, port 3000 – Compose network only)
  ├─ Discovery → clustering → matching → ranking
  ├─ EPG → XMLTV import → channel mapping → cached schedules
  ├─ Thumbnail service (bounded RAM cache)
  ├─ SQLite (/data/clips.sqlite) → aevio-data named volume
  └─ Public broadcaster/news endpoints (outbound HTTPS)
```

`frontend/` and `backend/` are separate npm workspaces; both Dockerfiles use the repository root as the build context and the shared lockfile, but install only their own dependencies. Backend runtime images contain no Vite or React. Both services run non-root, with read-only root filesystems, dropped Linux capabilities and no privilege escalation. The writable SQLite volume belongs to the backend user (UID 1000). The default network is project-scoped, but permits outbound requests; the backend has no host-published port.

- `GET /healthz`: process liveness (Caddy or Fastify).
- `GET /readyz`: checks backend database access and startup state; forwarded by Caddy. Availability of external sources is **not** a readiness dependency, so offline sources cannot restart a healthy service.
- Fastify emits JSON request/refresh/error logs. Caddy emits JSON access and runtime logs. Docker rotates logs via its local logging driver.
- On SIGTERM, Fastify stops polling, drains requests, waits for in-flight refresh work and closes SQLite.

The default endpoint is HTTP for LAN use, not a public TLS endpoint. Deploy behind a TLS-terminating reverse proxy (or configure Caddy for a real domain), restrict network access where appropriate, and verify source usage rights before public distribution.

## Development without Docker

Requires Node.js 22.13+ (Node 24 recommended).

```bash
npm ci
npm run dev
```

The root command launches Fastify on localhost:3000 and the Vite frontend dev server on localhost:5173. Vite **only proxies** API requests; it no longer runs backend modules. The existing local SQLite cache remains at `.aevio/clips.sqlite`. To run individually:

```bash
npm run dev --workspace @aevio/backend
npm run dev --workspace @aevio/frontend
```

For the built local preview: `npm run build && npm run preview`. Set `DATABASE_PATH`, `HOST`, `PORT`, `LOG_LEVEL` on the backend, and `AEVIO_API_ORIGIN` on Vite as needed.

## Versioned images and CI

GitHub Actions runs unit/API tests, the production build, a Chromium navigation test and a Docker Compose smoke test (including persistence across backend replacement) before publishing both containers for linux/amd64 and linux/arm64.

Images: `ghcr.io/kehrwasser/aevio-real-tv-frontend` and `ghcr.io/kehrwasser/aevio-real-tv-backend`. Pushes to main publish `latest` and `sha-<full commit SHA>`; semver tags such as `v1.0.0` publish `1.0.0` and `1.0` as well. Choose the **same immutable SHA tag** for both applications when deploying a specific revision:

```bash
AEVIO_VERSION=sha-<full-commit-sha> docker compose up -d --no-build --pull always --wait
```

Replace the placeholder with a published SHA tag, or use `AEVIO_VERSION=latest` for the moving main tag. If GHCR packages are private, authenticate using `docker login ghcr.io` with appropriate package-read permissions. Publication requires the repository's Actions/package permissions. To smoke-test a local running stack: `bash scripts/compose-smoke.sh` (it recreates the backend and writes/removes a test row).

## Live channel catalog

The modular catalog in `frontend/src/player/channels.ts` contains 22 channels: the original four, nine regional ARD channels (NDR Hamburg, WDR, BR Süd, MDR Sachsen, SWR Baden-Württemberg, hr, rbb Berlin, SR and Radio Bremen), KiKA, phoenix, Neo, Info, Deutsche Welle, WELT, N24 Doku, SPORT1 and DELUXE MUSIC. The remote-controlled list scrolls automatically to the selection.

The direct HTTPS HLS URLs are broadcaster/CDN candidates documented in [Free-TV](https://github.com/Free-TV/IPTV/blob/master/lists/germany.md), [iptv-org](https://github.com/iptv-org/iptv/blob/master/streams/de.m3u), [the N24 Doku stream discussion](https://www.dvbviewer.tv/forum/topic/68663-stream-l%C3%A4uft-nicht-mehr-im-media-server/) and [SPORT1 stream listing](https://github.com/udayaraj35/IPTV-Web-Player/blob/main/src/data/curatedChannels.ts). Official live offerings: [ARD](https://hilfe.ard.de/mediathek/ueber-die-mediathek-mt/sender-in-der-ard-mediathek/), [ZDF](https://www.zdf.de/live-tv), [WELT](https://www.welt.de/tv-programm-live-stream/), [SPORT1](https://www.sport1.de/tv-video/tv), [DELUXE MUSIC](https://deluxemusic.de/sender/deluxe-music/).

The new URLs are **not live-verified** in the development sandbox (external CDN access unavailable). Browser CORS, geo-restrictions, stream changes and programme availability can affect playback. Test each channel from the intended viewer network before production deployment; no proxy or access-control circumvention is implemented. ntv, Euronews, DMAX and Tele 5 remain pending until a suitable direct official stream is confirmed. ONE, tagesschau24 and ARD alpha are intentionally omitted because their linear channels [end on 1 January 2027](https://hilfe.ard.de/artikel/abschaltung-fernsehprogramme/).

## Electronic programme guide (EPG)

The backend now imports real programme schedules from [FreeEPG's documented German XMLTV feed](https://free-epg.de/docs/api) (default `https://free-epg.de/api/epg/de.xml.gz`). The independent `backend/src/epg/` module supports compressed and plain XMLTV, explicit channel IDs and display-name aliases for all 22 catalog stations, and provider adapters via `discover(now, signal)`. Regional variants must match explicitly; unmatched channels are left empty. XMLTV timestamps are normalized to Unix milliseconds and displayed in Europe/Berlin time.

- Startup refresh and subsequent updates every six hours; failed imports retry after 15 minutes. A streaming SAX parser, HTTP timeouts, independent download/expanded-size limits and rejection of custom entity declarations protect the importer without loading the complete national XML document into memory.
- The latest successful schedules are stored in the existing SQLite volume. Failed or incomplete imports retain relevant cached programmes and mark retained schedules as stale. Expired entries are never shown as current.
- `GET /api/epg` returns the cached schedule for each mapped channel for up to seven days, with update time, source and status. It never waits for the upstream network; readiness and live playback remain independent. The frontend polls while the live guide is open, shows a progress bar for an actual current programme, and shows fixed now/next programme cards. When a channel has no mapped entries, it explicitly says so.
- Configuration: `AEVIO_EPG_URL` (Compose) or `EPG_XMLTV_URL` (backend) overrides the HTTPS XMLTV source. `AEVIO_EPG_ENABLED=false` / `EPG_ENABLED=false` disables automatic network imports; previously cached data remain available.

On 28 December 2026 a real FreeEPG Germany feed (53 MiB of XML) was downloaded and processed by the streaming importer: 21 of 22 Aevio channels had a current programme, with 3,780 current/upcoming programmes. No matching German-language Deutsche Welle schedule was confirmed; other-language variants are deliberately not substituted. Coverage and freshness can change and should be monitored from the deployment host. Automated tests use deterministic XMLTV fixtures. Free access does not establish redistribution rights: verify source and underlying programme metadata licences before any public/commercial deployment, or disable/import from an authorized feed.

## Remote navigation

- **Sender** is the default mode. Down selects the next channel and Up the previous channel, without changing the playing channel; Left focuses the mode tabs; Enter tunes to the selected live channel. The fixed-height overlay shows the current and next programme side by side. Long descriptions can be expanded with Mehr anzeigen or I/Info, replacing the cards and tune button until collapsed.
- **Switch modes:** press **1** (Sender) or **2** (Clips) at any time, including while the menu is closed. Alternatively, open the menu, press Left in Sender to focus the tabs, then Right for Clips (Left for Sender). Enter or Down enters the selected mode. A keyboard's Tab key also toggles tab focus.
- **Clips:** navigate the three-column grid with the four arrows. Up from the top row returns to the tabs. Enter starts the selected MP4/HLS clip or opens the official embedded YouTube player.
- **Escape / Back, the close button, or clicking outside:** close the overlay. During clip playback, Back opens the clips menu again; the current media stays in the background until another item is selected. On clip completion the clip menu opens; no unrelated autoplay.
- On-screen controls and tiles also support a mouse.
- Playback starts automatically. If the browser restricts sound autoplay, playback starts muted and the next remote or pointer input enables sound. For a managed Chromium kiosk whose operator wants sound from startup, configure the launcher with `--autoplay-policy=no-user-gesture-required`. A normal webpage cannot override browser autoplay settings.

## Chromecast / Apple TV

- Use the Chromecast or Apple TV (AirPlay) button on the right of the bottom toolbar to choose a device. Once connected, the current media plays on the TV while the local picture continues silently.
- Browse channels and previews as usual. Confirming a channel or supported clip changes only the TV stream. The toolbar identifies the TV content; the local station label remains unchanged. Press the active cast button again to disconnect and restore local audio (subject to browser autoplay policy).
- Chromecast uses the Google Cast Web Sender SDK and Default Media Receiver. It requires a compatible browser (e.g. desktop Chrome) and a secure origin, including localhost. AirPlay uses Safari's native picker on a separate native video element. A compatible device on the local network is required. No backend changes or video proxy are needed.
- Direct HLS/MP4 media only; official YouTube embeds are not routed by these adapters. The local and remote streams are independent, not frame-synchronized, and consume additional bandwidth. Stream access, codec/CORS restrictions and native AirPlay route persistence depend on the receiver, browser and broadcaster.
- Automated tests simulate receiver APIs. Physical Chromecast and Apple TV devices have not been tested.

## Clips service

```text
Google News RSS + Tagesschau RSS -> news providers -> event clustering
                                                        |
MediathekViewWeb + Tagesschau API + YouTube Atom -> clip providers -> matching + ranking
                                                        |
                                          GET /api/clips -> TV grid
```

- `backend/src/clips/providers/news.mjs`: RSS adapters, normalized news article metadata. Google News is an external relevance input, not a reconstruction of Google's internal algorithm. Further RSS feeds can be registered through `NEWS_FEEDS`.
- `backend/src/clips/providers/mediathek.mjs`: latest short entries across indexed broadcasters, using [MediathekViewWeb](https://mediathekviewweb.de/) POST /api/query ([API reference](https://gist.github.com/bagbag/a2888478d27de0e989cf777f81fb33de)).
- `backend/src/clips/providers/tagesschau.mjs`: embedded videos from the [Tagesschau homepage API](https://www.tagesschau.de/api2u/homepage), including thumbnails when supplied.
- `events.mjs`: token-based headline clustering across distinct publishers (approximate publisher identity), weighted by recency and source count.
- `backend/src/clips/providers/youtube.mjs`: 18 verified canonical channel IDs, official [Atom feeds](https://www.youtube.com/feeds/videos.xml?channel_id=UC-1QyV5znTbu0PyUpmdQe2w), no API key. Editorial uploads from the last 30 days are mixed with news (one newest upload per channel first, maximum two per channel). No event match or duration limit required; Atom does not supply duration, so it remains unknown. Each channel has its own cache and status.
- `ranking.mjs`: lexical matching of clip titles/descriptions with clustered events, relevance and freshness scoring, one clip per event before secondary clips; maximum two per detected event. Unmatched clips are shown afterwards and not incorrectly labelled as news.
- `service.mjs`: refresh on server startup and every five minutes; concurrent requests share a refresh. Providers have timeouts and fail independently. Mediathek clips of 10–600 seconds from the last 48 hours qualify; YouTube uses the separate 30-day age limit. The latest successful metadata from each provider are kept in SQLite (`/data/clips.sqlite` in Docker, `.aevio/clips.sqlite` for root local development, ignored by Git) as a bounded fallback when a source fails.
- `thumbnails.mjs`: on-demand same-origin thumbnail endpoint by clip ID. Resolves existing artwork or original broadcaster-page video/OG metadata; caches image bytes (bounded, with expiry). Uses a fixed broadcaster and official YouTube image host allowlist and validated redirects, never arbitrary user-supplied URLs.
- `frontend/src/clips/`: independent clip data hook, grid, navigation and types. Existing live player supports MP4 as well as native/HLS.js HLS. YouTube uses the official IFrame Player API with the privacy-enhanced embed domain, loaded only when a YouTube video is selected; the menu pauses playback and completion returns to the Clips grid. Embedding restrictions and browser autoplay policies apply; a link to YouTube remains available. No stream extraction or rehosting.

The channel IDs and Atom responses were checked against the official channel pages on 2026-12-28. Massengeschmack-TV is now Orangeflix; Markus Krall is represented by his joint channel Krall & Bubeck. No uniquely attributable channel was found for Wirtschaftliche Freiheit or Norbert Aust; neither is silently substituted. The registry is the source of truth for adding channels. Set `YOUTUBE_ENABLED=false` for local backend development or `AEVIO_YOUTUBE_ENABLED=false` in Compose to disable these feeds.

The endpoint returns `{ updatedAt, clips, providers }`. Each provider reports `ok`, `stale`, or `unavailable`. The client refreshes while the clips menu is open. The timestamp is the refresh attempt time, not a claim that every source is current.

## Tests

```bash
npm test             # providers, validity, clustering, matching, ranking, cache, HTTP, grid navigation
npm run build        # TypeScript checking + Vite build
npx playwright-core install chromium --only-shell
npm run test:e2e     # mocked feeds/media, actual browser keyboard navigation
```

Set `CHROMIUM_PATH` to use an existing compatible Chromium/Chrome. No real video media is downloaded by the automated browser test.

## Scope / limitations

- The 22 live channels remain available even if programme data is unavailable. EPG data have been verified against a downloaded real feed (21/22 channels as of 28 December 2026); the live CDN streams have not been verified from the intended viewer network.
- No video files are stored, proxied or retransmitted. Playback links point directly to the broadcasters. Thumbnail image bytes are fetched on demand from broadcaster sites and cached in memory. Verify their usage rights and conditions before public/commercial deployment, especially RSS/metadata and thumbnail usage ([Tagesschau RSS terms](https://www.tagesschau.de/infoservices/rssfeeds)).
- The latest 250 MediathekView entries are sampled, not an exhaustive crawler. Its response does not reliably supply thumbnails, so Aevio resolves original artwork via broadcaster metadata. If the original image is unavailable, an MP4 tile tries a paused frame from the actual clip; if that also fails, it displays a labelled fallback tile. Stream expiry, geoblocking, CORS and browser sound-autoplay restrictions remain possible. There is no DRM bypass.
- Matching is intentionally heuristic, not semantic embeddings; same-event variants and publisher aliases can still evade deduplication. No personalized recommendations, persistent watch history or episode sequencing yet.
- Vite preview is for local evaluation. Production uses the separate Caddy and Fastify containers. SQLite is intentionally single-backend-instance storage; do not scale multiple writer replicas against the same volume without redesign.
