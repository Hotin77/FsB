# Film Student Assistant (Offline Script Breakdown + Scheduling)

An **offline-first** web app (PWA) for film students to:

- Import a script (paste text or load `.txt`)
- Auto-detect **scenes** (INT/EXT headings)
- Do **script breakdown** (cast/props/wardrobe/etc.)
- Generate **shot lists**
- Build a simple **shooting schedule** and **call sheet**

## Run locally

- Open `index.html` in a browser (Chrome/Edge recommended).
- For best PWA/service-worker behavior, serve via a local server:

```bash
python3 -m http.server 5173
```

Then open `http://localhost:5173`.

## Offline

- The app stores data in **IndexedDB**.
- A **service worker** caches the app shell so it works offline after first load.

## Project structure

- `index.html`: App shell
- `styles.css`: UI styling
- `app.js`: Router + screens
- `db.js`: IndexedDB wrapper
- `parser.js`: Screenplay parsing utilities
- `sw.js`: Service worker (offline cache)
- `manifest.webmanifest`: PWA manifest

