/**
 * Captures the site for the portfolio PDF.
 *
 * Drives headless Chrome over the DevTools protocol rather than using
 * `--screenshot`, because half of what is worth showing only exists after an
 * interaction: the binder has to be scrolled to turn a page, and the viewer has
 * to be opened by clicking a tile. Node 24 ships a WebSocket client, so this
 * needs nothing installed.
 */

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;
const SITE = process.env.SITE ?? "http://localhost:3100";
// Relative to this file, so `npm run pdf` works from the project root.
const HERE = import.meta.dirname;
const OUT = process.env.OUT ?? join(HERE, "shots");
const PROFILE = process.env.PROFILE ?? join(HERE, "profile-cdp");

const DESKTOP = { width: 1440, height: 900, scale: 2 };
const PHONE = { width: 414, height: 896, scale: 3 };

mkdirSync(OUT, { recursive: true });

/* ----------------------------------------------------------------- cdp -- */

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(e.data);
      const waiter = this.pending.get(msg.id);
      if (waiter) {
        this.pending.delete(msg.id);
        msg.error ? waiter.reject(new Error(msg.error.message)) : waiter.resolve(msg.result);
      }
    });
  }

  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    return new CDP(ws);
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  /** Evaluates in the page and waits for a returned promise to settle. */
  async eval(expression) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.text ?? "evaluate failed");
    return result.value;
  }
}

/* --------------------------------------------------------------- shots -- */

/** Turns the binder to a spread and lets the damping settle. */
const turnTo = (i) => `
  (async () => {
    window.scrollTo({ top: ${i} * window.innerHeight, behavior: 'instant' });
    await new Promise(r => setTimeout(r, 1500));
    return window.scrollY;
  })()
`;

/** Opens the nth tile matching a selector, then waits for the viewer. */
const openTile = (filter, nth = 0, extra = "") => `
  (async () => {
    const tiles = [...document.querySelectorAll('.shot__open')]
      .filter(t => ${filter});
    const t = tiles[${nth}];
    if (!t) return 'no tile';
    t.scrollIntoView({ block: 'center' });
    await new Promise(r => setTimeout(r, 300));
    t.click();
    await new Promise(r => setTimeout(r, 900));
    ${extra}
    return document.querySelector('.viewer') ? 'open' : 'failed';
  })()
`;

const SHOTS = [
  {
    file: "01-cover",
    url: "/",
    wait: 4000,
    caption: "The homepage is a ring binder, rendered in WebGL. The cover is drawn at runtime from the CMS.",
  },
  { file: "02-spread-01", url: "/", wait: 3500, js: turnTo(1), caption: "Scrolling turns the sheets. Each page is composited in the browser from the live catalogue." },
  { file: "03-spread-02", url: "/", wait: 3500, js: turnTo(2), caption: "Photography — a contact sheet printed from whatever is in the database that morning." },
  { file: "04-spread-03", url: "/", wait: 3500, js: turnTo(3), caption: "Videography. Add a piece in the CMS and it appears here on the next load." },
  { file: "05-spread-04", url: "/", wait: 3500, js: turnTo(4), caption: "Production, and the closing page." },
  { file: "06-directing", url: "/work/directing", wait: 3000, caption: "Directing. The grid is art-directed on a twelve-column rhythm, so no row reads as a grid." },
  { file: "07-photography", url: "/work/photography", wait: 3000, caption: "Photography, with frame counts on anything holding a gallery." },
  { file: "08-videography", url: "/work/videography", wait: 3000, caption: "Videography. Every tile carries a poster frame chosen from the footage itself." },
  { file: "09-production", url: "/work/production", wait: 3000, caption: "Production." },
  {
    file: "10-viewer-film",
    url: "/work/videography",
    wait: 2500,
    js: openTile("t.querySelector('.shot__play')", 1),
    caption: "Clicking a film opens it in place — no navigation, so closing it returns you to the same scroll position.",
  },
  {
    file: "11-viewer-gallery",
    url: "/work/photography",
    wait: 2500,
    js: openTile("t.querySelector('.shot__count')", 0, "document.querySelector('.viewer__next')?.click(); await new Promise(r=>setTimeout(r,600));"),
    caption: "Stills open into the same viewer. Arrow keys on desktop, swipe on a phone.",
  },
  { file: "12-about", url: "/about", wait: 2500, caption: "About — the prints are taped down, each frame following its photograph's own proportions." },
  { file: "13-contact", url: "/contact", wait: 2000, caption: "Contact." },
  { file: "14-admin", url: "/admin/login", wait: 2000, caption: "The CMS behind it: a private admin that writes straight to Postgres and object storage." },
  { file: "15-phone-home", url: "/", wait: 4000, phone: true, caption: "On a phone the binder centres and the bar becomes a menu." },
  { file: "16-phone-work", url: "/work/photography", wait: 3000, phone: true, caption: "The section grid reflows to two columns." },
];

/* ----------------------------------------------------------------- run -- */

const chrome = spawn(CHROME, [
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--hide-scrollbars",
  "--mute-audio",
], { stdio: "ignore" });

async function debuggerUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://localhost:${PORT}/json/new?about:blank`, { method: "PUT" });
      const page = await res.json();
      if (page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error("Chrome never came up");
}

const manifest = [];

try {
  const cdp = await CDP.open(await debuggerUrl());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  for (const shot of SHOTS) {
    const vp = shot.phone ? PHONE : DESKTOP;
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: vp.scale,
      mobile: Boolean(shot.phone),
    });

    await cdp.send("Page.navigate", { url: SITE + shot.url });
    await sleep(shot.wait ?? 2500);

    if (shot.js) {
      const outcome = await cdp.eval(shot.js).catch((e) => `error: ${e.message}`);
      console.log(`  ${shot.file}: ${outcome}`);
      await sleep(700);
    }

    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    writeFileSync(`${OUT}/${shot.file}.png`, Buffer.from(data, "base64"));
    manifest.push({ file: `${shot.file}.png`, caption: shot.caption, phone: Boolean(shot.phone) });
    console.log(`✓ ${shot.file}`);
  }

  writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2));
  console.log(`\n${manifest.length} shots → ${OUT}`);
} finally {
  chrome.kill();
}
