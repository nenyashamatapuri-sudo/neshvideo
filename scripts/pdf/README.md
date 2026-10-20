# Portfolio PDF

Rebuilds `brand/neshvideo-portfolio.pdf` — the leave-behind that shows the site
to someone who is not sitting in front of it.

```bash
npm run build && npx next start -p 3100     # in one terminal
npm run pdf                                  # in another
```

Three steps, all using what macOS already has — no dependencies are installed
for this.

1. **`capture.mjs`** drives headless Chrome over the DevTools protocol and
   writes sixteen screens to `scripts/pdf/shots/`. It uses CDP rather than
   Chrome's `--screenshot` flag because half of what is worth showing only
   exists after an interaction: the binder has to be scrolled to turn a sheet,
   and the viewer has to be opened by clicking a tile. Node 24 ships a
   WebSocket client, so this needs nothing from npm.

2. **`builddoc.mjs`** writes `doc.html` — an A4-landscape document that reuses
   the site's own palette and type. Going through HTML rather than placing
   pages with PDFKit means the browser handles pagination and the captions can
   be edited as text.

3. **Chrome prints it.** `--print-to-pdf` on the local file.

The captures are 2× (3× for phone screens) and get downsampled to ~2000px JPEGs
before the document is built; at full resolution the PDF comes out at 45MB,
which is too heavy to email, against 4.4MB downsampled.

## Editing the captions

They live in the `SHOTS` array in `capture.mjs`, next to the URL and the
interaction each screen needs. The narrative pages — the cover, the "What it
is" spread, the back — are in `builddoc.mjs`.

## Notes

- The server must be a production build. `next dev` injects its own overlay,
  which lands in the screenshots.
- Chrome runs against a throwaway profile in `scripts/pdf/profile-cdp/`, so
  this never touches a real browser session.
- `shots/`, `doc.html` and the profiles are generated and git-ignored. The
  finished PDF is committed, because that is the thing being sent to people.
