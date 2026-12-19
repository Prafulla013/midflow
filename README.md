# Midflow

Midflow is a website of everyday file tools. It lets you edit, merge, convert, compress and sign PDFs, work with images, audio and video, and translate documents. Most tools run in your browser, so your files stay on your device.

## Run locally

```
npm install
npm run dev
```

Open http://localhost:3000.



## How each group of tools works

| Tools | How it runs |
| --- | --- |
| PDF edit, merge, split, compress, rotate, crop, unlock, sign, watermark | In the browser with pdf-lib and pdf.js |
| Word, Excel, PPTX, RTF, HTML, EPUB to and from PDF; image tools; QR codes | In the browser |
| Convert to audio or video, GIFs, video compression | In the browser with ffmpeg.wasm |
| Noise remover | In the browser with RNNoise (a small neural filter for speech) |
| Vocal remover | In the browser with stereo phase cancellation (no AI) |
| Music generator | In the browser with a built-in synthesizer, driven by keywords in your description (no AI) |
| Translate PDF | In the browser with Transformers.js. English with German, Spanish or French uses small Opus-MT models (about 100 MB each). Other pairs use NLLB-200 (about 600 MB) |
| Transcribe audio and video | In the browser with Whisper models through Transformers.js (40 to 250 MB depending on accuracy) |
| Text to speech | In the browser with Kokoro (about 90 MB, English voices) |
| YouTube transcript | Our server route fetches the public captions for the link you enter |

The AI models download from the public Hugging Face model host the first time a tool is used and are cached by the browser. After that they work without a connection.

## Signature details

Motion in midflow always shows something the app really does, instead of decoration.

## Signature details

Motion in midflow tracks what the app is actually doing instead of acting as decoration.

- **The Gate.** On the home page, file tokens travel across the band and change type as they cross the center line (e.g., `report.pdf` becomes `report.docx`). That center line is the "mid" in midflow.
- **The progress visual.** While a tool runs, a token carrying your actual filename moves toward the gate in step with real progress and flips to the output name as it crosses. Merge converges several files into one, split fans one file into parts, and compress narrows the token. Each tool's flow is defined in `src/lib/flow-model.ts`.
- **The pen.** In the footer, the orange dot from the logo draws my signature in one continuous stroke when it scrolls into view, using a public-domain single-line handwriting font (Hershey Script) smoothed into curves.
- **Smaller touches.** Button fill sweep, drawn underlines, a sliding category indicator, files dropping into the list, and a drawn check mark when a job finishes.
- **Accessibility.** Motion is disabled when `prefers-reduced-motion` is set, and decorative animations are hidden from screen readers.


## License

Copyright (c) 2026 Prafulla Shrestha. All rights reserved. See `LICENSE`.
