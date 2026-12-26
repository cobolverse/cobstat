#!/usr/bin/env node
// Opens the page in Chrome (WebGL 2 on SwiftShader, as CI has no GPU) and checks
// that the COBOL drew the tiles, at desktop and phone size, from made-up data,
// from data/snapshot.json alone, and live from GitHub. Screenshots go to the
// folder given as the first argument.
//
//   npm install --no-save playwright-core@1 && node test/browser.mjs shots
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(new URL('..', import.meta.url).pathname), shots = path.resolve(process.argv[2] ?? 'shots');
const live = !process.argv.includes('--no-live');
fs.mkdirSync(shots, { recursive: true });

let chromium, channel;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('playwright-core')); channel = 'chrome'; }

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.cob': 'text/plain' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const browser = await chromium.launch({ channel, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
let failed = 0;
const check = (ok, what, name) => { results.push(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${what}`); if (!ok) failed++; };

async function visit(name, url, { viewport = { width: 1280, height: 900 }, scale = 1, mobile = false, offline = false, expectFirst = null } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  if (offline) await page.route('https://api.github.com/**', r => r.abort());
  await page.goto(base + url);
  await page.waitForFunction(() => window.cobstat?.tiles.length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(1500);

  const facts = await page.evaluate(() => {
    const { tiles, stage } = window.cobstat;
    const px = stage ? stage.read() : null, [w, h] = stage ? stage.size : [0, 0];
    let lit = 0;
    if (px) for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 0.25) lit++;
    // The first card's left rim, halfway down. read() counts rows from the bottom.
    const across = Number(getComputedStyle(document.getElementById('tiles')).gridTemplateColumns.split(' ').length);
    const tileH = h / Math.ceil(tiles.length / across), pr = w / document.getElementById('board').clientWidth;
    const x = Math.round(9.5 * pr), y = Math.round(h - tileH / 2), o = (y * w + x) * 4;
    return {
      count: tiles.length, links: document.querySelectorAll('#tiles a').length, flat: document.getElementById('board').classList.contains('flat'),
      lit: px ? lit / (w * h) : 0, rim: px ? [px[o], px[o + 1], px[o + 2]] : null, first: tiles[0]?.state, source: document.getElementById('source').textContent,
    };
  });
  check(!facts.flat, 'the shader ran', name);
  check(facts.links === facts.count && facts.count > 0, `${facts.count} tiles, ${facts.links} links`, name);
  check(facts.lit > 0.05, `${(facts.lit * 100).toFixed(1)}% of pixels lit`, name);
  if (facts.rim) {
    const [r, g] = facts.rim, want = expectFirst ?? facts.first;
    if (want === 2) check(r > g * 1.5, `first card is failing and its rim is red (${r.toFixed(2)}, ${g.toFixed(2)})`, name);
    if (want === 1) check(g > r * 1.5, `first card is passing and its rim is green (${r.toFixed(2)}, ${g.toFixed(2)})`, name);
  }
  check(!errors.length, errors.length ? `errors: ${errors.join(' | ')}` : 'no errors', name);
  results.push(`     ${name}: ${facts.source}`);
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
  return { page, context };
}

{
  const { page, context } = await visit('fixture-desktop', '/?fixture', { expectFirst: 2 });
  // The editor: a mistake is reported with its line, and putting it back works.
  await page.evaluate(() => { document.getElementById('shader').open = true; });
  await page.fill('#code', (await page.inputValue('#code')).replace('MOVE 0.018 TO OUT-R', 'MOVE 0.018 TO NOWHERE'));
  await page.click('#run');
  const error = await page.textContent('#error');
  check(/^Line \d+/.test(error), `a broken edit says "${error.slice(0, 60)}"`, 'editor');
  await page.click('#undo');
  check((await page.textContent('#error')) === '', 'putting it back clears the error', 'editor');
  check((await page.locator('#dials input').count()) === 5, 'five dials', 'editor');
  await page.screenshot({ path: path.join(shots, 'editor.png'), fullPage: true });
  await context.close();
}
await (await visit('fixture-phone', '/?fixture', { viewport: { width: 390, height: 844 }, scale: 3, mobile: true, expectFirst: 2 })).context.close();
if (fs.existsSync(path.join(root, 'data/snapshot.json'))) {
  await (await visit('snapshot-only', '/', { offline: true })).context.close();
  if (live) await (await visit('live', '/')).context.close();
}

await browser.close();
server.close();
console.log(results.join('\n'));
if (failed) { console.log(`${failed} checks failed`); process.exit(1); }
