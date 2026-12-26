#!/usr/bin/env node
// Draws the dashboard on the CPU, with cobgl's JavaScript back end, into a PNG.
// The same COBOL as the page; no browser or GPU needed.
//   node scripts/render-cpu.mjs [snapshot.json|--fixture] out.png [cssWidth] [pixelRatio] [clock]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { compile } from '../vendor/cobgl/cobgl.js';
import { summarize, order, frameValues } from '../src/model.js';
import { layout } from '../src/layout.js';
import { fixture } from '../test/fixture.mjs';

const [from = '--fixture', out = 'preview.png', css = '960', ratio = '1', clock = '1.3'] = process.argv.slice(2);
const snap = from === '--fixture' ? fixture(Date.parse('2026-12-26T19:00:00Z')) : JSON.parse(fs.readFileSync(from, 'utf8'));
const now = Date.parse(snap.generated_at);
const tiles = order(snap.repos.map(r => ({ name: r.name, ...summarize(r.runs, now) })));
const pr = Number(ratio), grid = layout(Number(css), tiles.length);
const W = Math.round(Number(css) * pr), H = Math.round(grid.height * pr);

const src = fs.readFileSync(new URL('../cobol/COBSTAT.cob', import.meta.url), 'utf8');
const { L, RUN } = new Function(compile(src, { target: 'js', file: 'COBSTAT.cob' }).code)();
const v = frameValues(tiles);
Object.assign(L, { SCREEN_W: W, SCREEN_H: H, CLOCK: Number(clock), TILE_COUNT: v['TILE-COUNT'], TILES_ACROSS: grid.across,
  TILE_W: grid.tileW * pr, TILE_H: grid.tileH * pr, HOVER_TILE: 0, PX_SIZE: pr });
for (let i = 0; i < v['TILE-COUNT']; i++) [L.R_STATE[i], L.R_AGE[i], L.R_STREAK[i], L.R_FLAKE[i]] = v['REPO-TABLE'].slice(i * 4, i * 4 + 4);
L.H_CODE.set(v['HISTORY-TABLE']);
L.LABELS.set(Buffer.from(v['REPO-NAME'].join(''), 'latin1'));

const raw = Buffer.alloc((W * 3 + 1) * H);
const byte = x => Math.max(0, Math.min(255, Math.round(x * 255)));
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  for (let x = 0; x < W; x++) {
    L.PIXEL_X = x + 0.5; L.PIXEL_Y = H - y - 0.5;
    RUN();
    const o = y * (W * 3 + 1) + 1 + x * 3;
    raw[o] = byte(L.OUT_R); raw[o + 1] = byte(L.OUT_G); raw[o + 2] = byte(L.OUT_B);
  }
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${tiles.length} tiles, ${W}x${H} -> ${out}`);
