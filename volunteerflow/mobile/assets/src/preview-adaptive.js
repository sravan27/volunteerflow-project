// Verification only: composite adaptive-icon.svg onto the brand-color background
// (#0284c7) the way Android will at install-time, masked into the three common
// shapes (circle, squircle, rounded-square). Output goes to a temp file just
// so we can eyeball the result.

const path = require('path');
const fs   = require('fs');
const { chromium } = require('playwright');

const SRC_DIR = __dirname;
const OUT_PATH = path.resolve(SRC_DIR, '_adaptive-preview.png');

async function main() {
  const svg = fs.readFileSync(path.join(SRC_DIR, 'adaptive-icon.svg'), 'utf8');

  const html = `<!DOCTYPE html>
<html><head><style>
  html,body{margin:0;padding:0;background:#1a1a1a;font-family:system-ui;color:#fff;}
  .row{display:flex;gap:32px;padding:32px;align-items:center;justify-content:center;}
  .tile{width:240px;text-align:center;}
  .tile-label{font-size:14px;opacity:0.7;margin-top:8px;}
  .icon{width:240px;height:240px;background:#0284c7;display:flex;align-items:center;justify-content:center;}
  .icon svg{width:100%;height:100%;}
  .circle{border-radius:50%;}
  .squircle{border-radius:48px;}
  .square{border-radius:24px;}
</style></head>
<body>
  <div class="row">
    <div class="tile">
      <div class="icon circle">${svg}</div>
      <div class="tile-label">Circle mask (Pixel)</div>
    </div>
    <div class="tile">
      <div class="icon squircle">${svg}</div>
      <div class="tile-label">Squircle mask (Samsung)</div>
    </div>
    <div class="tile">
      <div class="icon square">${svg}</div>
      <div class="tile-label">Rounded square (stock)</div>
    </div>
  </div>
</body></html>`;

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setViewportSize({ width: 880, height: 320 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: OUT_PATH, type: 'png' });
  await browser.close();
  console.log(`wrote ${OUT_PATH}`);
}

main().catch(e => { console.error(e); process.exit(1); });
