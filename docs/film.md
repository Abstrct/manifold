# A Nocturne on film

Run from the checkout with the project dependencies, Chrome or Playwright Chromium, and `ffmpeg` with libx264 on the path. Set `CHROMIUM_PATH` to a headless Chromium executable if needed. The destination folder must exist. Choose a new output filename each time.

```sh
node scripts/nocturne-film.mjs docs/river-nocturne.svg /tmp/river.mp4
node scripts/nocturne-film.mjs night.svg night.mp4 --wav Manifold-Nocturne.wav --fps 24
```

In [Nocturne](nocturne.md), use **Save playable picture**. For your own pitch and stereo width, also choose **Fold time → Save sound** on the same night. The optional WAV must match the game’s 32 kHz, 16-bit stereo format and exact folded length. Equal lengths alone cannot establish that two files belong together. Without a WAV the game renders the default stereo performance.

The film is 1080 × 1080 H.264 at 30 fps or 24 with `--fps 24`. Its outer arc and clock follow elapsed Dream time. The final six seconds hold the last reading. The MP4 carries 32 kHz stereo AAC. Keep the WAV for lossless sound.

Rendering is offline. Only the bounded numerical score passes through `readNight` to the renderer. It draws a fresh plate and every light without loading supplied markup, opening a saved profile or accessing the game. Anyone who sees the film can still recognize the timing and pattern of the night.
