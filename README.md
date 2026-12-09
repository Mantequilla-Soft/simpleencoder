# Simple Encode

Shrink videos right in the browser with [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm).
Nothing is uploaded to an encoding server: the video is encoded on the user's
own device. Part of the Butter Auth family, built for the 3Speak community.

Other sites (3Speak first) can open it as a **popup**, hand it a video, and get
the encoded file back for their normal upload. See [`sdk/`](sdk/README.md).

Live: https://simpleencode.3speak.tv · popup demo: https://simpleencode.3speak.tv/demo.html

## Features

- **Local encoding**: H.264 + AAC in MP4, `yuv420p` (plays in every browser), fast start
- **Presets**: Light, Medium, Strong (CRF 24 / 28 / 32)
- **Size limit**: Original, 1080p or 720p, measured on the short side, so it works for
  portrait and landscape video and never upscales
- **Big files**: the source is read in place (WORKERFS), not copied into memory
- **Live stats**: progress, time left, speed, frames per second, output size so far
- **Popup mode**: opened by another site, it sends the result straight back
  (or offers to send the original when encoding would not make it smaller)
- **Self-hosted engine**: the ffmpeg core is served from this site, not from a CDN
- **Installable** (PWA), works offline once loaded

## Quick start

```bash
npm ci
npm run build   # static site in dist/
npm run lint
```

`npm run dev` starts the Vite dev server for local work only. Never expose a dev
server publicly; deploy the `dist/` build.

## Hosting

`dist/` is a static site. Serve it with:

- **no** `Cross-Origin-Opener-Policy: same-origin` header. Popup mode needs
  `window.opener`. (Without that header the engine runs single-threaded, which is
  what it uses.)
- `application/wasm` as the type for `.wasm` files
- long caching for `/assets/*` (file names are hashed) and no caching for `index.html`
- if you add a Content Security Policy: `script-src 'self' 'wasm-unsafe-eval'`,
  `connect-src 'self' blob:`, `media-src 'self' blob:`, `img-src 'self' blob: data:`,
  `worker-src 'self'`

## Project layout

```
src/
├── components/Encoder.jsx   # the whole screen: pick, settings, encoding, result
├── components/Logo.jsx      # Butter Auth logo that leans toward the cursor (from Butter Auth)
├── components/CardSpotlight.jsx  # honeycomb spotlight trail on the card (from Butter Auth)
├── components/ProgressRing.jsx
├── lib/engine.js            # ffmpeg.wasm: load, encode, cancel
├── lib/bridge.js            # popup side of the hand-over protocol
├── lib/probe.js             # duration, size and preview frame of the picked video
├── brand.js                 # name, links, sites shown by name in the popup
├── butrauth.css             # Butter Auth base styles, copied as is (card, background, buttons, footer)
└── index.css                # Simple Encode's own styles on top
sdk/
├── simpleencode.js          # opener side: openEncoder()
└── index.d.ts
public/
├── demo.html, demo.js       # a page that opens the popup like 3Speak would
└── service-worker.js, manifest.json, icons
```

## License

MIT. Based on the Simple Video Compressor by @meno.
