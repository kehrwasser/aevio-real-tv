# Aevio Real TV

Minimal React / TypeScript / SCSS TV-first prototype with a fullscreen HLS live player, a channel browser, and a muted picture-in-picture preview.

## Start

```bash
npm install
npm run dev
```

Open the URL printed by Vite.

## Navigation

- **Up / Down:** select the next / previous channel cyclically, without changing the playing channel.
- **Left / Right:** browse the selected channel's EPG entries.
- **Enter:** tune to the selected channel.
- **Escape:** close the channel overlay.
- The on-screen buttons work with a mouse too.

## Notes

- Four channels: Das Erste, ZDF, ARTE and 3sat.
- EPG titles, descriptions and schedules are **mock data**, not a live TV guide. The picture-in-picture player always previews the *live* channel, even while browsing a future programme.
- Live stream URLs, availability, CORS and browser autoplay compatibility have not been verified. Browsers can require a click before sound-enabled playback starts.
- No backend is needed for the prototype.
