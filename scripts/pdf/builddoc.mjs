/**
 * Assembles the captured screens into a print document, which Chrome then
 * turns into the PDF. Going through HTML rather than laying pages out with
 * PDFKit means the document can use the site's own typography and let the
 * browser handle pagination.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HERE = import.meta.dirname;
const shots = JSON.parse(readFileSync(join(HERE, "shots/manifest.json"), "utf8"));

/*
 * The captures are 2x (3x for phones). Printed straight in, the PDF comes out
 * at 45MB, which is too heavy to email; downsampled to roughly 200dpi at A4 it
 * is 4.4MB and looks no different on paper or on screen.
 */
const PRINT_DIR = join(HERE, "shots-print");
mkdirSync(PRINT_DIR, { recursive: true });

for (const s of shots) {
  const width = s.phone ? 1150 : 2000;
  const out = join(PRINT_DIR, s.file.replace(/\.png$/, ".jpg"));
  execFileSync("sips", [
    "-s", "format", "jpeg",
    "-s", "formatOptions", "84",
    "-Z", String(width),
    join(HERE, "shots", s.file),
    "--out", out,
  ], { stdio: "ignore" });
}

const FACTS = { pieces: 27, films: 16, stills: 43, sections: 4 };

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const plates = shots
  .map((s, i) => {
    const n = String(i + 1).padStart(2, "0");
    return `<div class="sheet plate${s.phone ? " plate--phone" : ""}">
  <figure>
    <img src="shots-print/${s.file.replace(/\.png$/, ".jpg")}" alt="" />
  </figure>
  <figcaption>
    <span class="plate__no">${n}</span>
    <span class="plate__text">${esc(s.caption)}</span>
  </figcaption>
</div>`;
  })
  .join("\n");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>NESHVIDEO — portfolio site</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Roboto+Mono:wght@400;700&family=Inter:wght@400;600;700&display=swap" rel="stylesheet" />
<style>
  @page { size: A4 landscape; margin: 0; }

  :root {
    --ink: #0c0a0a;
    --ink-2: #161313;
    --paper: #f2ede3;
    --dim: #948b86;
    --red: #e3251b;
    --gold: #e9a733;
    --rule: rgba(242,237,227,0.22);
  }

  * { box-sizing: border-box; }

  html, body { margin: 0; padding: 0; background: var(--ink); }

  body {
    font-family: Inter, -apple-system, Helvetica, Arial, sans-serif;
    color: var(--paper);
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .sheet {
    position: relative;
    width: 297mm;
    height: 210mm;
    padding: 14mm 16mm;
    background: var(--ink);
    overflow: hidden;
    page-break-after: always;
    break-after: page;
    display: flex;
    flex-direction: column;
  }
  .sheet:last-child { page-break-after: auto; break-after: auto; }

  /* ------------------------------------------------------------ cover -- */

  .cover { justify-content: center; }

  .cover__band {
    position: absolute;
    inset: 0 0 auto 0;
    height: 104mm;
    background: linear-gradient(180deg, #ff4332 0%, var(--red) 62%, #c21d14 100%);
  }
  /* The torn edge from the site's own cover, as one path. */
  .cover__tear {
    position: absolute;
    top: 96mm;
    left: 0;
    width: 100%;
    height: 14mm;
    background: var(--ink);
    clip-path: polygon(0 42%, 4% 30%, 9% 46%, 14% 28%, 19% 44%, 25% 26%, 31% 45%, 37% 29%, 43% 47%, 49% 27%, 55% 44%, 61% 30%, 67% 46%, 73% 28%, 79% 45%, 85% 29%, 91% 46%, 96% 31%, 100% 44%, 100% 100%, 0 100%);
  }

  /* The title sits wholly inside the red, the way it does on the site's own
     cover. Straddling the torn edge read as a mistake rather than a device. */
  .cover__inner { position: absolute; top: 11mm; left: 16mm; right: 16mm; z-index: 2; }
  .cover__below { position: absolute; top: 116mm; left: 16mm; right: 16mm; z-index: 2; }

  /* Anton's glyphs are tall for its em box: at 0.84 the two words collided. */
  .cover h1 {
    font-family: Anton, Impact, "Arial Black", sans-serif;
    font-size: 36mm;
    line-height: 1.0;
    letter-spacing: -0.015em;
    margin: 0;
    text-transform: uppercase;
  }
  .cover h1 span { display: block; }
  .cover h1 .two { color: rgba(242,237,227,0.9); }

  .cover__rule { width: 48mm; height: 1.4mm; background: var(--gold); margin-bottom: 5mm; }

  .cover__line {
    font-size: 5.6mm;
    font-weight: 600;
    margin: 0 0 3mm;
  }
  .cover__sub {
    font-family: "Roboto Mono", monospace;
    font-size: 3.1mm;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--dim);
    margin: 0;
  }

  .cover__foot {
    position: absolute;
    left: 16mm;
    right: 16mm;
    bottom: 12mm;
    display: flex;
    justify-content: space-between;
    font-family: "Roboto Mono", monospace;
    font-size: 2.9mm;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--dim);
  }
  .cover__foot b { color: var(--paper); font-weight: 700; }

  /* ------------------------------------------------------------ intro -- */

  .lede {
    font-size: 5.2mm;
    line-height: 1.5;
    font-weight: 600;
    max-width: 150mm;
    margin: 0 0 9mm;
  }

  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14mm; }
  .cols p { font-size: 3.5mm; line-height: 1.62; color: rgba(242,237,227,0.82); margin: 0 0 4mm; }

  .kicker {
    font-family: "Roboto Mono", monospace;
    font-size: 2.9mm;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--red);
    margin: 0 0 4mm;
    padding-bottom: 2.5mm;
    border-bottom: 1px solid var(--rule);
    font-weight: 700;
  }

  .figures { display: flex; gap: 12mm; margin-top: auto; padding-top: 8mm; border-top: 1px solid var(--rule); }
  .figures div { flex: 1; }
  .figures b {
    display: block;
    font-family: Anton, Impact, sans-serif;
    font-size: 13mm;
    line-height: 1;
    color: var(--paper);
  }
  .figures span {
    font-family: "Roboto Mono", monospace;
    font-size: 2.7mm;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--dim);
  }

  .stack { list-style: none; margin: 0; padding: 0; }
  .stack li {
    font-family: "Roboto Mono", monospace;
    font-size: 3mm;
    letter-spacing: 0.06em;
    padding: 2mm 0;
    border-bottom: 1px solid rgba(242,237,227,0.1);
    display: flex;
    justify-content: space-between;
    gap: 6mm;
  }
  .stack li span:last-child { color: var(--dim); text-align: right; }

  /* ------------------------------------------------------------ plate -- */

  .plate figure {
    margin: 0;
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .plate img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    border: 0.5mm solid #0a0908;
    box-shadow: 0 0 0 0.25mm rgba(242,237,227,0.16);
  }
  .plate--phone img { max-height: 158mm; }

  .plate figcaption {
    flex: none;
    display: flex;
    align-items: baseline;
    gap: 5mm;
    padding-top: 5mm;
    margin-top: 5mm;
    border-top: 1px solid var(--rule);
  }
  .plate__no {
    font-family: Anton, Impact, sans-serif;
    font-size: 6mm;
    color: var(--red);
    flex: none;
  }
  .plate__text {
    font-family: "Roboto Mono", monospace;
    font-size: 3mm;
    line-height: 1.55;
    letter-spacing: 0.05em;
    color: rgba(242,237,227,0.78);
  }

  /* ------------------------------------------------------------- back -- */

  .back { justify-content: center; }
  .back h2 {
    font-family: Anton, Impact, sans-serif;
    font-size: 18mm;
    line-height: 0.9;
    margin: 0 0 6mm;
    text-transform: uppercase;
  }
  .back a { color: var(--red); text-decoration: none; font-weight: 700; }
  .back__contact { font-size: 4.6mm; line-height: 1.8; }
  .back__contact div { margin-bottom: 1mm; }
</style>
</head>
<body>

<!-- cover -->
<div class="sheet cover">
  <div class="cover__band"></div>
  <div class="cover__tear"></div>
  <div class="cover__inner">
    <h1><span>NESH</span><span class="two">VIDEO</span></h1>
  </div>
  <div class="cover__below">
    <div class="cover__rule"></div>
    <p class="cover__line">Director / Photographer / Videographer based in Amsterdam.</p>
    <p class="cover__sub">Portfolio site — design &amp; build</p>
  </div>
  <div class="cover__foot">
    <span><b>neshvideo.com</b></span>
    <span>${new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>
  </div>
</div>

<!-- what it is -->
<div class="sheet">
  <p class="kicker">What it is</p>
  <p class="lede">
    A portfolio that behaves like a printed book. The homepage is a ring binder you
    scroll to turn, rendered in 3D, and every page in it is printed from the same
    database that drives the rest of the site.
  </p>
  <div class="cols">
    <div>
      <p>
        The brief was a site that did not look like a template. The work is film and
        stills, so the site is built as a portfolio book: a binder sitting on a table,
        its sheets turning as you scroll, each spread introducing a discipline.
      </p>
      <p>
        Nothing in it is hard-coded. The binder's pages are drawn in the browser at
        load time from whatever is in the catalogue — add a piece in the admin and it
        is printed into the book on the next visit, remove one and it is gone.
      </p>
      <p>
        Work opens where you click it rather than on a new page, so closing a film
        returns you to the same place in the same grid. Film streams from Vimeo;
        stills are served from object storage.
      </p>
    </div>
    <div>
      <p class="kicker">Built with</p>
      <ul class="stack">
        <li><span>Framework</span><span>Next.js 16 · React 19 · TypeScript</span></li>
        <li><span>3D</span><span>three.js · React Three Fiber</span></li>
        <li><span>Page art</span><span>Canvas 2D, composited at runtime</span></li>
        <li><span>Database</span><span>Supabase Postgres, row-level security</span></li>
        <li><span>Media</span><span>Supabase Storage · Vimeo</span></li>
        <li><span>CMS</span><span>Custom admin, built for this site</span></li>
        <li><span>Hosting</span><span>Netlify, ISR</span></li>
      </ul>
    </div>
  </div>
  <div class="figures">
    <div><b>${FACTS.pieces}</b><span>Pieces</span></div>
    <div><b>${FACTS.sections}</b><span>Sections</span></div>
    <div><b>${FACTS.films}</b><span>Films</span></div>
    <div><b>${FACTS.stills}</b><span>Stills</span></div>
  </div>
</div>

${plates}

<!-- back -->
<div class="sheet back">
  <h2>Let's make<br />something.</h2>
  <div class="back__contact">
    <div><a href="https://www.neshvideo.com">www.neshvideo.com</a></div>
    <div>info@neshvideo.com</div>
    <div>+31 6 506 11 68</div>
  </div>
</div>

</body>
</html>`;

writeFileSync(join(HERE, "doc.html"), html);
console.log(`doc.html written — ${shots.length} plates`);
