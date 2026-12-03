// Regenerates the brand images from HTML: public/og.png (link previews), the app icons
// public/icon-192.png, public/icon-512.png, app/apple-icon.png and app/favicon.ico.
// Run from web/: `node scripts/brand-images.mjs` (needs `npx playwright install chromium` once).
// Colors are the light theme's tokens in app/globals.css.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const INK = "#1f1d1a";
const CANVAS = "#f8f5ee";
const MUTED = "#6f6a62";
const ORANGE = "#e9774a";
const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const slash = `<span style="color:${ORANGE}">/</span>`;
const BOARDS = ["Dresden", "Leipzig", "Chemnitz", "Berlin", "Global", "Remote"];

const og = `<body style="margin:0;width:1200px;height:630px;background:${CANVAS};color:${INK};font-family:${FONT};
  box-sizing:border-box;padding:70px 80px">
  <div style="font-size:42px;font-weight:700;letter-spacing:-0.035em">intern${slash}stack</div>
  <div style="margin-top:62px;font-size:84px;font-weight:700;line-height:1.18;letter-spacing:-0.02em">
    Student tech jobs,<br>updated every morning.</div>
  <div style="margin-top:34px;font-size:34px;color:${MUTED}">Werkstudent · Internship · Thesis &nbsp;—&nbsp; AI, data &amp; software</div>
  <div style="margin-top:44px;display:flex;gap:15px">${BOARDS.map(
    (b) => `<span style="background:${INK};color:${CANVAS};font-size:28px;font-weight:700;padding:12px 22px;border-radius:999px">${b}</span>`,
  ).join("")}</div>
</body>`;

// `radius` rounds the corners; the favicon needs them, because an .ico only takes PNGs with an alpha channel.
const icon = (size, radius = 0) => `<body style="margin:0;background:transparent">
  <div style="width:${size}px;height:${size}px;border-radius:${radius}px;background:${INK};color:${CANVAS};
    font-family:${FONT};font-weight:700;display:grid;place-items:center">
  <div style="font-size:${Math.round(size * 0.42)}px;letter-spacing:-0.04em;line-height:1">i${slash}s</div></div>
</body>`;

/** An .ico file holding PNG images (supported by every current browser). */
function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const entries = pngs.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size % 256, 0);
    e.writeUInt8(size % 256, 1);
    e.writeUInt16LE(1, 4); // color planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)]);
}

const browser = await chromium.launch();
const page = await browser.newPage();
async function shot(html, width, height) {
  await page.setViewportSize({ width, height });
  await page.setContent(html);
  return page.screenshot({ clip: { x: 0, y: 0, width, height }, omitBackground: true });
}

writeFileSync(join(web, "public/og.png"), await shot(og, 1200, 630));
for (const size of [192, 512]) writeFileSync(join(web, `public/icon-${size}.png`), await shot(icon(size), size, size));
writeFileSync(join(web, "app/apple-icon.png"), await shot(icon(180), 180, 180));
const favicons = [];
for (const size of [16, 32, 48]) favicons.push({ size, data: await shot(icon(size, size / 8), size, size) });
writeFileSync(join(web, "app/favicon.ico"), ico(favicons));
await browser.close();
console.log("brand images written");
