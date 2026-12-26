# cobstat

The CI of every public [cobolverse](https://github.com/cobolverse) repo on one page, one tile each, and every
pixel of every tile computed by one COBOL program, [`cobol/COBSTAT.cob`](cobol/COBSTAT.cob), that
[cobgl](https://github.com/cobolverse/cobgl) compiles to a GPU shader as the page loads.

![cobstat, drawn from made-up repos](docs/preview.png)

## Reading a tile

| | |
|---|---|
| **Colour** | the newest commit on the default branch: green passing, red failing, amber running, grey cancelled, slate no CI. Failing repos come first |
| **Glow** | how recent that run is. It fades over about a day (the `FRESH-HOURS` dial) |
| **Caption** | `FAIL 20M X12`: the state, how long ago, and the pass streak |
| **Holes** | the last 16 commits, oldest on the left. A half-amber hole passed after a retry |
| **Bar** | the pass streak again, full at 30 |
| **Static** | a flaky history: passes that needed a retry, or one failure with passes on both sides |

A commit's state is the worst of its runs: one failing workflow makes the commit fail, one still running makes
it running. Pull request runs are left out.

## Where the data comes from

Two places, so that the page is live without needing a token:

1. **A snapshot.** [`scripts/snapshot.mjs`](scripts/snapshot.mjs) lists the org's public, unarchived, non-fork
   repos and the newest 40 runs on each default branch, and writes `data/snapshot.json`. The Pages workflow runs
   it every ten minutes with the workflow's own `GITHUB_TOKEN` and deploys it with the site.
2. **The browser.** Every three minutes the page reads the snapshot again and asks GitHub's API itself, with no
   token: one call for the list of repos, then the runs of at most five repos that were pushed since their
   newest run or have a run in progress. It keeps 15 of the 60 calls an hour GitHub allows a browser, uses ETags
   so an unchanged answer is free, and says on the page where its data came from and how old it is.

**Only public repos are ever shown.** The browser has no token, so it can't see anything else, and the snapshot
asks for `type=public` and drops anything private, internal, archived or forked. A repo that goes private
disappears at the next look.

## The COBOL

`COBSTAT.cob` is a pixel program. The page lays the tiles out ([`src/layout.js`](src/layout.js)) and hands it:

| LINKAGE | what |
|---|---|
| `GRID` | how many tiles, how many across, their size, and the tile under the pointer |
| `REPO-TABLE`, `REPO OCCURS 96` | state, hours since the newest run, pass streak, flakiness. A texture on the GPU |
| `HISTORY-TABLE`, `H-RUN OCCURS 16` | the last 16 commits of each repo. Another texture |
| `LABELS`, `PIC X(20) OCCURS 96` | the names, drawn with cobgl's `DRAW-TEXT` |

Everything else, the cards, the glow, the captions with their digits, the holes, the static and the scan lines,
is paragraphs of COBOL. The page has an editor under the tiles: change the program and press Run, or turn a
dial (`FRESH-HOURS`, `GLOW`, `NOISE-AMOUNT`, `SCAN`, `CORNER`).

`vendor/cobgl/` is cobgl's `src/` at the commit in [`vendor/cobgl/VERSION`](vendor/cobgl/VERSION), so the
page needs no build step and no CDN.

## Try it

```sh
python3 -m http.server 8000             # then open http://localhost:8000/?fixture
GITHUB_TOKEN=... node scripts/snapshot.mjs && python3 -m http.server 8000   # real repos
node scripts/render-cpu.mjs --fixture preview.png   # the same COBOL on the CPU, to a PNG
```

`?fixture` shows a dozen made-up repos with every kind of tile and makes no network calls.

## How do we know it's right?

- `npm test`: the model (worst-run rule, streaks, flakiness, ordering, public only) and the COBOL, which
  compiles to GLSL and whose JavaScript twin is checked for the right colours at the right places.
- [`test/browser.mjs`](test/browser.mjs), in CI: Chrome on SwiftShader opens the page with made-up data at
  desktop and phone size, from the snapshot with GitHub blocked, and live. It checks that the shader ran, that
  every tile has a link, that the first card's rim has the right colour, that the editor reports a mistake by
  line, and that nothing threw. The screenshots, and the same dashboard drawn on the CPU, are the `screenshots`
  artifact of each run.

## Publishing

The Pages workflow does nothing while the repo is private. To go live: make the repo public and turn on Pages
with **GitHub Actions** as the source. The page is then at `https://cobolverse.github.io/cobstat/`, rebuilt
every ten minutes. Setting the repository variable `COBSTAT_PUBLISH` to `false` stops it again.
