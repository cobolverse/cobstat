// COBSTAT.cob compiles for the GPU, and its JavaScript twin draws what the tiles say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile } from '../vendor/cobgl/cobgl.js';
import { summarize, order, frameValues } from '../src/model.js';
import { layout } from '../src/layout.js';
import { fixture } from './fixture.mjs';

const source = fs.readFileSync(new URL('../cobol/COBSTAT.cob', import.meta.url), 'utf8');

test('compiles to GLSL with the tables as textures', () => {
  const r = compile(source, { memory: true, dials: true, file: 'COBSTAT.cob' });
  assert.deepEqual(r.samplers.map(s => s.name).sort(), ['HISTORY-TABLE', 'REPO-TABLE']);
  assert.ok(r.uniforms.some(u => u.name === 'LABELS' && u.type === 'bytes'));
  assert.deepEqual(r.dials.map(d => d.name), ['FRESH-HOURS', 'GLOW', 'NOISE-AMOUNT', 'SCAN', 'CORNER']);
});

test('every line fits in 72 columns', () => {
  source.split('\n').forEach((l, i) => assert.ok(l.length <= 72, `line ${i + 1} is ${l.length} long`));
});

test('the CPU twin colours each card by its state', () => {
  const NOW = Date.parse('2026-12-26T19:00:00Z');
  const tiles = order(fixture(NOW).repos.map(r => ({ name: r.name, ...summarize(r.runs, NOW) })));
  const g = layout(960, tiles.length), v = frameValues(tiles), H = g.height;
  const { L, RUN } = new Function(compile(source, { target: 'js' }).code)();
  Object.assign(L, { SCREEN_W: 960, SCREEN_H: H, CLOCK: 0, TILE_COUNT: v['TILE-COUNT'], TILES_ACROSS: g.across, TILE_W: g.tileW, TILE_H: g.tileH, HOVER_TILE: 0, PX_SIZE: 1 });
  for (let i = 0; i < tiles.length; i++) [L.R_STATE[i], L.R_AGE[i], L.R_STREAK[i], L.R_FLAKE[i]] = v['REPO-TABLE'].slice(i * 4, i * 4 + 4);
  L.H_CODE.set(v['HISTORY-TABLE']);
  L.LABELS.set(Buffer.from(v['REPO-NAME'].join(''), 'latin1'));
  // A spot on each card's rim, halfway down its left edge.
  const rim = i => {
    const col = i % g.across, row = Math.floor(i / g.across);
    L.PIXEL_X = col * g.tileW + 9.5; L.PIXEL_Y = H - (row * g.tileH + g.tileH / 2);
    RUN();
    return [L.OUT_R, L.OUT_G, L.OUT_B];
  };
  const [fr, fg] = rim(0);                        // failing
  assert.ok(fr > fg * 2, `failing rim ${fr} ${fg}`);
  const pass = tiles.findIndex(t => t.state === 1);
  const [pr, pg] = rim(pass);
  assert.ok(pg > pr * 2, `passing rim ${pr} ${pg}`);
  // Off the last tile: the floor.
  L.PIXEL_X = 959.5; L.PIXEL_Y = 0.5; RUN();
  assert.ok(L.OUT_R < 0.1 && L.OUT_G < 0.1);
});
