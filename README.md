# OpenMind AI

A mobile-first, browser-local book research MVP.

## What it does
- Import plain-text books in `.txt` or `.md` format.
- Split books into searchable passages.
- Search your library with keyword matching.
- Show relevant source excerpts and book/passsage references.
- Keep the library in IndexedDB on the current device/browser.
- Install as a PWA where supported.

## What it does not do yet
This version has no generative language model, embeddings, semantic vector search, PDF/EPUB parser, cloud sync, or ChatGPT-grade reasoning. Its answers are extractive and evidence-led. It does not send book contents to a server.

## Run locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

Deploy as a Render Static Site:
- Build command: `npm install && npm run build`
- Publish directory: `dist`
- Branch: `main`

## Privacy and storage
Imported files are processed in the browser and stored in IndexedDB for this browser profile. Clearing browser site data will delete the local library. There is no account or cross-device sync.
