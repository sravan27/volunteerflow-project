// Rasterize VolunteerFlow brand SVGs to PNGs at the sizes app.json expects.
// Run from project root:  node volunteerflow/mobile/assets/src/rasterize.js
//
// Uses Playwright headless Chromium for pixel-perfect SVG -> PNG rendering.
// No external image-processing deps required.

const path = require('path');
const fs   = require('fs');
const { chromium } = require('playwright');

const SRC_DIR = __dirname;
const OUT_DIR = path.resolve(__dirname, '..');

const targets = [
  { svg: 'icon.svg',          out: 'icon.png',          width: 1024, height: 1024, transparent: false },
  { svg: 'adaptive-icon.svg', out: 'adaptive-icon.png', width: 1024, height: 1024, transparent: true  },
  { svg: 'splash.svg',        out: 'splash.png',        width: 1242, height: 2436, transparent: false },
  { svg: 'favicon.svg',       out: 'favicon.png',       width: 48,   height: 48,   transparent: false },
];

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ deviceScaleFactor: 1 });

  for (const t of targets) {
    const svgPath = path.join(SRC_DIR, t.svg);
    const svg = fs.readFileSync(svgPath, 'utf8');

    const html = `<!DOCTYPE html>
<html><head><style>
  html,body { margin:0; padding:0; width:${t.width}px; height:${t.height}px; ${t.transparent ? 'background:transparent;' : ''} }
  svg { display:block; width:100%; height:100%; }
</style></head><body>${svg}</body></html>`;

    const page = await ctx.newPage();
    await page.setViewportSize({ width: t.width, height: t.height });
    await page.setContent(html, { waitUntil: 'load' });

    const outPath = path.join(OUT_DIR, t.out);
    await page.screenshot({
      path: outPath,
      omitBackground: t.transparent,
      type: 'png',
      clip: { x: 0, y: 0, width: t.width, height: t.height },
    });
    await page.close();

    const stat = fs.statSync(outPath);
    console.log(`wrote ${t.out} (${t.width}x${t.height}, ${stat.size} bytes)`);
  }

  await ctx.close();
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
