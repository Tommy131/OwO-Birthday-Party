// Renders public/og-invite.jpg (1200x630), the picture link previews show for an invitation.
// Run after changing the artwork: node scripts/generate_og_image.mjs
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
import path from "node:path";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/og-invite.jpg");
const html = `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; display: grid; place-items: center; overflow: hidden;
    font-family: "Segoe UI", "Noto Sans", Arial, sans-serif; color: #fff7fb;
    background: radial-gradient(circle at 20% 15%, #9f1239 0, transparent 55%),
      radial-gradient(circle at 85% 90%, #6d28d9 0, transparent 50%), #1b0b24; }
  .card { width: 1040px; height: 470px; border-radius: 36px; padding: 56px 64px; display: grid;
    align-content: center; gap: 22px; text-align: center;
    background: rgba(255,255,255,.07); border: 3px solid #ffd166; }
  .cake { font-size: 150px; line-height: 1; }
  h1 { font-size: 78px; letter-spacing: .02em; }
  p { font-size: 34px; color: #ffd166; letter-spacing: .22em; text-transform: uppercase; }
</style><div class="card"><div class="cake">🎂</div><h1>OwO Birthday Party</h1><p>You are invited</p></div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.screenshot({ path: out, type: "jpeg", quality: 86 });
await browser.close();
console.log("wrote", out);
