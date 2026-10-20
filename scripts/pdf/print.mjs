/**
 * Prints the assembled document to the finished PDF.
 *
 * Chrome is the renderer because it is the thing that drew the screenshots and
 * the thing the site is designed against — the document's CSS and the site's
 * CSS get interpreted by the same engine, so the leave-behind and the site
 * cannot drift apart typographically.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const HERE = import.meta.dirname;
const ROOT = resolve(HERE, "../..");

const doc = join(HERE, "doc.html");
const out = join(ROOT, "brand", "neshvideo-portfolio.pdf");

if (!existsSync(CHROME)) {
  console.error("Google Chrome is not installed at the expected path.");
  process.exit(1);
}
if (!existsSync(doc)) {
  console.error("No doc.html — run capture.mjs and builddoc.mjs first.");
  process.exit(1);
}

mkdirSync(join(ROOT, "brand"), { recursive: true });

const result = spawnSync(
  CHROME,
  [
    "--headless=new",
    `--user-data-dir=${join(HERE, "profile-print")}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--no-pdf-header-footer",
    // The document and its images are both on disk; without this the <img>
    // tags resolve to nothing and every plate prints blank.
    "--allow-file-access-from-files",
    // Long enough for the webfonts to arrive; the headings fall back to Impact
    // without it, which is close but not the face the site uses.
    "--virtual-time-budget=25000",
    `--print-to-pdf=${out}`,
    `file://${doc}`,
  ],
  { stdio: ["ignore", "ignore", "pipe"] }
);

if (!existsSync(out)) {
  console.error("Chrome produced no PDF.");
  console.error(String(result.stderr).split("\n").slice(-5).join("\n"));
  process.exit(1);
}

const mb = (statSync(out).size / 1024 / 1024).toFixed(1);
console.log(`brand/neshvideo-portfolio.pdf — ${mb}MB`);
