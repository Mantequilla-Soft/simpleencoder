# Simple Encode client

Open the Simple Encode popup from your site, let the user shrink a video in
their own browser, and get the finished `File` back, ready for your normal
upload. One file, no dependencies, ESM, browser only.

## Use

Copy `simpleencode.js` (and `index.d.ts` if you use TypeScript) into your app.
Bundling a copy is better than loading it from the encoder's host.

```js
import { openEncoder } from './simpleencode.js'

compressButton.addEventListener('click', async () => {
  try {
    const { file, encoded, originalSize } = await openEncoder({ file: pickedFile })
    await upload(file) // your existing upload flow
  } catch (err) {
    if (err.code === 'popup_blocked') showHint('Allow popups for this site')
    else if (err.code !== 'closed' && err.code !== 'cancelled') console.error(err)
  }
})
```

Call `openEncoder()` straight from the click handler, before any `await`, or
the browser blocks the popup. If the user picks the file first, keep it and
open the encoder from a second click (as `/demo.html` does).

## Options

| Option       | Default                            | Meaning |
|--------------|------------------------------------|---------|
| `file`       | none                               | `File` or `Blob` to encode. Without it the user picks one in the popup. |
| `preset`     | `'medium'`                         | `'light'`, `'medium'` or `'strong'` (CRF 24 / 28 / 32). The user can change it. |
| `resolution` | `'original'`                       | `'original'`, `'1080'` or `'720'`: caps the short side, never upscales. |
| `autoStart`  | `false`                            | Start as soon as the engine is ready. |
| `hardware`   | user's last choice, else on        | Hardware acceleration: the browser's own H.264 encoder (graphics chip where there is one). Many times faster, files bigger. Videos it cannot handle go to the standard engine by themselves. The user can change it. |
| `onProgress` | none                               | `({ stage, progress })`, progress 0..1, about twice a second. |
| `signal`     | none                               | `AbortSignal`; abort closes the popup. |
| `url`        | `https://simpleencode.3speak.tv/`  | Where the encoder runs. |
| `display`    | `'auto'`                           | `'auto'`: a full-screen layer on your page on touch devices, a popup elsewhere. `'popup'` or `'layer'` forces one. On phones a popup is a whole new tab, and Firefox for Android deletes its copy of every picked file as soon as any tab opens another site, so the encoder could no longer read it there. |

It resolves `{ file, encoded, originalSize, engine }`. `encoded` is `false`
when the encoded file came out bigger and the user chose to send the original
instead. `engine` is `'gpu'`, `'browser'` or `'ffmpeg'` (`null` for the original).

It rejects with a `SimpleEncodeError` whose `code` is `popup_blocked`, `closed`
(the user closed the window), `cancelled` (the user pressed cancel), `aborted`
(your `signal`) or `bad_result`.

## How it works

The popup and your page talk with `postMessage`:

1. popup → opener: `simpleencode:ready` (repeated until answered; carries nothing)
2. opener → popup: `simpleencode:init` with the file and options
3. popup → opener: `simpleencode:progress`, then `simpleencode:done` with the `File`, or `simpleencode:cancel`

In the layer the encoder runs in an iframe and talks to `window.parent` the
same way.

After `ready`, the popup only reads messages from `window.opener` and only sends
to the origin that answered, so no other tab or frame can feed it a file or
receive the result. The client only accepts messages from the popup window it
opened, at the encoder's origin. Files are passed by reference, so even a
multi-GB video is not copied.

Your page must not send `Cross-Origin-Opener-Policy: same-origin` (that cuts
the popup off from `window.opener`); `same-origin-allow-popups` or none is fine.
