# Aevio Real TV

TV-first React / TypeScript / SCSS prototype with a fullscreen HLS live player, a channel browser, muted picture-in-picture preview and a modular short-video feed.

## Start

Requires Node.js 22.13+ (built-in SQLite).

```bash
npm ci
npm run dev
```

Open the URL printed by Vite. For a built preview: `npm run build && npm run preview`. Both modes expose the same-origin `GET /api/clips` endpoint; serving only the static `dist` directory will not provide clips.

## Remote navigation

- **Sender** is the default mode. Down selects the next channel and Up the previous channel, without changing the playing channel; Left / Right browse the mock EPG; Enter tunes to the selected live channel.
- **Switch modes:** press **1** (Sender) or **2** (Clips) at any time, including while the menu is closed. Alternatively, open the menu, press Left at the first EPG entry to focus the tabs, then Right for Clips (Left for Sender). Enter or Down enters the selected mode. A keyboard's Tab key also toggles tab focus.
- **Clips:** navigate the three-column grid with the four arrows. Up from the top row returns to the tabs. Enter starts the selected MP4/HLS clip.
- **Escape / Back:** close the overlay. During clip playback, Back opens the clips menu again; the current media stays in the background until another item is selected. On clip completion the clip menu opens; no unrelated autoplay.
- On-screen controls and tiles also support a mouse.
- Playback starts automatically. If the browser restricts sound autoplay, playback starts muted and the next remote or pointer input enables sound. For a managed Chromium kiosk whose operator wants sound from startup, configure the launcher with `--autoplay-policy=no-user-gesture-required`. A normal webpage cannot override browser autoplay settings.

## Clips service

```text
Google News RSS + Tagesschau RSS -> news providers -> event clustering
                                                        |
MediathekViewWeb + Tagesschau API -> clip providers -> matching + ranking
                                                        |
                                          GET /api/clips -> TV grid
```

- `server/clips/providers/news.mjs`: RSS adapters, normalized news article metadata. Google News is an external relevance input, not a reconstruction of Google's internal algorithm. Further RSS feeds can be registered through `NEWS_FEEDS`.
- `server/clips/providers/mediathek.mjs`: latest short entries across indexed broadcasters, using [MediathekViewWeb](https://mediathekviewweb.de/) POST /api/query ([API reference](https://gist.github.com/bagbag/a2888478d27de0e989cf777f81fb33de)).
- `server/clips/providers/tagesschau.mjs`: embedded videos from the [Tagesschau homepage API](https://www.tagesschau.de/api2u/homepage), including thumbnails when supplied.
- `events.mjs`: token-based headline clustering across distinct publishers (approximate publisher identity), weighted by recency and source count.
- `ranking.mjs`: lexical matching of clip titles/descriptions with clustered events, relevance and freshness scoring, one clip per event before secondary clips; maximum two per detected event. Unmatched clips are shown afterwards and not incorrectly labelled as news.
- `service.mjs`: refresh on server startup and every five minutes; concurrent requests share a refresh. Providers have timeouts and fail independently. Only clips of 10–600 seconds from the last 48 hours qualify. The latest successful metadata from each provider are kept in local SQLite (`.aevio/clips.sqlite`, ignored by Git) as a bounded fallback when a source fails.
- `thumbnails.mjs`: on-demand same-origin thumbnail endpoint by clip ID. Resolves existing artwork or original broadcaster-page video/OG metadata; caches image bytes (bounded, with expiry). Uses a fixed broadcaster host allowlist and validated redirects, never arbitrary user-supplied URLs.
- `src/clips/`: independent clip data hook, grid, navigation and types. Existing live player supports MP4 as well as native/HLS.js HLS.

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

- Four original live channels remain: Das Erste, ZDF, ARTE and 3sat. EPG remains mock data.
- No video files are stored, proxied or retransmitted. Playback links point directly to the broadcasters. Thumbnail image bytes are fetched on demand from broadcaster sites and cached in memory. Verify their usage rights and conditions before public/commercial deployment, especially RSS/metadata and thumbnail usage ([Tagesschau RSS terms](https://www.tagesschau.de/infoservices/rssfeeds)).
- The latest 250 MediathekView entries are sampled, not an exhaustive crawler. Its response does not reliably supply thumbnails, so Aevio resolves original artwork via broadcaster metadata. If the original image is unavailable, an MP4 tile tries a paused frame from the actual clip; if that also fails, it displays a labelled fallback tile. Stream expiry, geoblocking, CORS and browser sound-autoplay restrictions remain possible. There is no DRM bypass.
- Matching is intentionally heuristic, not semantic embeddings; same-event variants and publisher aliases can still evade deduplication. No personalized recommendations, persistent watch history or episode sequencing yet.
- Vite preview is for local evaluation, not a hardened public production server.
