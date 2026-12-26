// cobstat: the page. It keeps a list of public cobolverse repos and their newest
// runs, and hands them to cobol/COBSTAT.cob, which draws every tile on the GPU.
import { createStage } from './vendor/cobgl/stage.js';
import { summarize, order, frameValues, describe, humanAge, CODE } from './src/model.js';
import { client } from './src/github.js';
import { layout } from './src/layout.js';

const ORG = 'cobolverse';
const REFRESH_MS = 3 * 60e3;     // how often the page looks again
const RUN_CALLS = 5;             // at most this many repos re-read per look
const KEEP_CALLS = 15;           // never spend the last of the hourly budget
const params = new URLSearchParams(location.search);
const FIXTURE = params.has('fixture');
const still = matchMedia('(prefers-reduced-motion: reduce)');

const $ = id => document.getElementById(id);
const board = $('board'), canvas = $('screen'), nav = $('tiles'), sourceLine = $('source');
const gh = client();

const repos = new Map();          // name -> { name, url, branch, pushed_at, runs }
let snapshotAt = 0, liveAt = 0, lastError = null, tiles = [], hover = 0, grid = null, stage = null;
let original = '', held = null;   // held: a fixed CLOCK, for tests

/* ---- data */

function newestRun(repo) { return repo.runs?.length ? Math.max(...repo.runs.map(r => Date.parse(r.at))) : 0; }
function running(repo) { return repo.runs?.some(r => r.st !== 'completed'); }

// authoritative: this list says which repos exist, so a repo missing from it (made
// private, archived, deleted) leaves the page. Otherwise the list only adds runs.
function take(list, { authoritative }) {
  if (authoritative) for (const name of [...repos.keys()]) if (!list.some(r => r.name === name)) repos.delete(name);
  for (const r of list) {
    const old = repos.get(r.name);
    if (!old) { if (authoritative || !liveAt) repos.set(r.name, { ...r }); continue; }
    Object.assign(old, { url: r.url, branch: r.branch, pushed_at: r.pushed_at ?? old.pushed_at });
    if (r.runs && newestRun(r) >= newestRun(old)) old.runs = r.runs;
  }
}

async function loadSnapshot() {
  if (FIXTURE) {
    const { fixture } = await import('./test/fixture.mjs');
    const snap = fixture();
    take(snap.repos, { authoritative: true });
    snapshotAt = Date.parse(snap.generated_at);
    return;
  }
  try {
    const res = await fetch(`data/snapshot.json?at=${Math.floor(Date.now() / 60e3)}`);
    if (!res.ok) return;
    const snap = await res.json();
    const at = Date.parse(snap.generated_at);
    if (at <= snapshotAt) return;
    // The live list, when there is one, says which repos exist; the snapshot only adds runs.
    take(snap.repos.filter(r => r.private === false), { authoritative: !liveAt });
    snapshotAt = at;
  } catch { /* no snapshot yet: the live view still works */ }
}

async function loadLive() {
  if (FIXTURE) return;
  if (gh.budget.remaining !== null && gh.budget.remaining <= KEEP_CALLS && Date.now() < gh.budget.reset) return;
  try {
    take(await gh.publicRepos(ORG), { authoritative: true });
    liveAt = Date.now();
    const stale = [...repos.values()]
      .filter(r => !r.runs || running(r) || Date.parse(r.pushed_at) > newestRun(r))
      .sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at));
    const spare = gh.budget.remaining === null ? RUN_CALLS : Math.min(RUN_CALLS, gh.budget.remaining - KEEP_CALLS);
    for (const repo of stale.slice(0, Math.max(0, spare))) {
      try { repo.runs = await gh.runs(ORG, repo); } catch (e) { if (e.status === 403 || e.status === 429) throw e; }
    }
    lastError = null;
  } catch (e) {
    lastError = e.status === 403 || e.status === 429 ? 'limit' : 'offline';
  }
}

async function refresh() {
  await loadSnapshot();
  await loadLive();
  rebuild();
}

function rebuild() {
  const now = Date.now();
  tiles = order([...repos.values()].map(r => ({ name: r.name, url: r.url, ...summarize(r.runs ?? [], now) })));
  const count = s => tiles.filter(t => s.includes(t.state)).length;
  $('n-fail').textContent = count([CODE.FAIL]);
  $('n-run').textContent = count([CODE.RUNNING]);
  $('n-pass').textContent = count([CODE.PASS, CODE.RETRY_PASS]);
  $('n-none').textContent = count([CODE.NONE, CODE.CANCELLED]);
  place();
  links();
  tell();
}

function tell() {
  const ago = t => Date.now() - t < 60e3 ? 'just now' : `${humanAge((Date.now() - t) / 3.6e6)} ago`;
  let text;
  if (FIXTURE) text = 'Made-up repos, to show every kind of tile. Remove ?fixture from the address for the real ones.';
  else if (liveAt) text = `Live from GitHub, checked ${ago(liveAt)}.` + (gh.budget.remaining !== null ? ` ${gh.budget.remaining} of this browser's 60 calls an hour left.` : '');
  else if (snapshotAt) text = `From a snapshot taken ${ago(snapshotAt)}.`;
  else text = 'No data yet.';
  if (lastError === 'limit') text += ` GitHub's hourly limit for this browser is used up, so live updates wait until ${new Date(gh.budget.reset || Date.now() + 3.6e6).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
  if (lastError === 'offline' && !FIXTURE) text += ' GitHub could not be reached just now.';
  if (!stage) text = `This browser can't run the shader, so here is the list. ${text}`;
  sourceLine.textContent = text;
}

/* ---- layout and links */

function place() {
  grid = layout(board.clientWidth, tiles.length);
  canvas.style.height = `${grid.height}px`;
  nav.style.gridTemplateColumns = `repeat(${grid.across}, 1fr)`;
  nav.style.gridAutoRows = `${grid.tileH}px`;
}

function links() {
  const have = [...nav.children];
  tiles.forEach((t, i) => {
    const a = have[i] ?? nav.appendChild(Object.assign(document.createElement('a'), { innerHTML: '<span class="label"></span>' }));
    a.href = `${t.url}/actions`;
    a.title = describe(t);
    a.querySelector('.label').textContent = describe(t);
    a.dataset.tile = i + 1;
  });
  for (const a of have.slice(tiles.length)) a.remove();
}

board.addEventListener('pointermove', e => {
  if (!grid) return;
  const r = board.getBoundingClientRect(), col = Math.floor((e.clientX - r.left) / grid.tileW), row = Math.floor((e.clientY - r.top) / grid.tileH);
  const n = row * grid.across + col + 1;
  hover = col < grid.across && n <= tiles.length ? n : 0;
});
board.addEventListener('pointerleave', () => { hover = 0; });
nav.addEventListener('focusin', e => { hover = Number(e.target.dataset.tile) || 0; });
nav.addEventListener('focusout', () => { hover = 0; });
addEventListener('resize', () => { if (tiles.length) place(); });

/* ---- drawing */

function values(seconds) {
  const pr = Math.min(devicePixelRatio ?? 1, 2);
  const w = Math.round(board.clientWidth * pr), h = Math.round(grid.height * pr);
  return { ...frameValues(tiles), CLOCK: seconds, 'TILES-ACROSS': grid.across, 'TILE-W': w / grid.across, 'TILE-H': h / grid.rows, 'HOVER-TILE': hover, 'PX-SIZE': pr };
}

function loop(ms) {
  if (stage && grid && tiles.length) stage.frame(values(held ?? (still.matches ? 1.3 : ms / 1000)));
  if (still.matches) setTimeout(() => requestAnimationFrame(loop), 1000);
  else requestAnimationFrame(loop);
}

/* ---- the COBOL, editable */

function dials(list) {
  const box = $('dials');
  box.replaceChildren(...list.map(d => {
    const label = document.createElement('label'), input = document.createElement('input'), out = document.createElement('output');
    Object.assign(input, { type: 'range', min: d.min ?? 0, max: d.max ?? Math.max(1, d.value * 2), step: 'any', value: d.value });
    out.textContent = (+d.value).toFixed(2);
    input.addEventListener('input', () => { stage.turn(d.name, +input.value); out.textContent = (+input.value).toFixed(2); });
    label.append(d.name, input, out);
    return label;
  }));
}

function run(source) {
  const result = stage.edit({ name: 'COBSTAT', pixel: source, file: 'COBSTAT.cob' });
  $('error').textContent = result.ok ? '' : `Line ${result.error.line}: ${result.error.message}`;
  if (result.ok) { for (const d of result.dials) stage.turn(d.name); dials(result.dials); }
  return result;
}

$('run').addEventListener('click', () => run($('code').value));
$('undo').addEventListener('click', () => { $('code').value = original; run(original); });

/* ---- start */

original = await (await fetch('cobol/COBSTAT.cob')).text();
$('code').value = original;
try {
  stage = createStage(canvas);
  const first = run(original);
  if (!first.ok) throw new Error(first.error.message);
} catch (e) {
  stage = null;
  board.classList.add('flat');
  sourceLine.textContent = `This browser can't run the shader (${e.message}), so here is the list.`;
}
await refresh();
requestAnimationFrame(loop);
setInterval(refresh, REFRESH_MS);
setInterval(() => { rebuild(); }, 30e3);   // ages move on
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - Math.max(liveAt, snapshotAt) > REFRESH_MS) refresh(); });
window.cobstat = { get tiles() { return tiles; }, get stage() { return stage; }, get grid() { return grid; }, values, refresh, hold(seconds) { held = seconds; } };
