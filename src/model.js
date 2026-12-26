// From GitHub's workflow runs to the numbers the COBOL tile reads.
//
// Used by the page and by scripts/snapshot.mjs, so the snapshot and the live
// view mean the same thing. No dependencies, runs in a browser or in Node.

export const MAX_REPOS = 96;   // REPO OCCURS 96 TIMES in cobol/COBSTAT.cob
export const HISTORY = 16;     // H-RUN OCCURS 16 TIMES
export const NAME_LEN = 20;    // REPO-NAME PIC X(20)

// The codes the COBOL knows. A commit gets one; a repo's state is its newest commit's.
export const CODE = { NONE: 0, PASS: 1, FAIL: 2, RUNNING: 3, CANCELLED: 4, RETRY_PASS: 5 };
export const WORDS = ['no CI', 'passing', 'failing', 'running', 'cancelled', 'passing after a retry'];

const FAILED = new Set(['failure', 'timed_out', 'startup_failure']);
const IGNORED_EVENTS = new Set(['pull_request', 'pull_request_target']);

/** Keep only what the tile needs from one run of the API, so a snapshot stays small. */
export function slimRun(run) {
  return {
    sha: run.head_sha,
    br: run.head_branch,
    wf: run.workflow_id ?? run.name,
    name: run.name,
    ev: run.event,
    st: run.status,
    co: run.conclusion,
    n: run.run_attempt ?? 1,
    at: run.created_at,
    up: run.updated_at,
    url: run.html_url,
  };
}

/** Runs on the default branch, newest first. */
export function defaultBranchRuns(runs, branch) {
  return runs
    .filter(r => !IGNORED_EVENTS.has(r.ev) && (!branch || !r.br || r.br === branch))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** The code for one commit, from all its runs. */
export function commitCode(runs) {
  if (!runs.length) return CODE.NONE;
  if (runs.some(r => r.st !== 'completed')) return CODE.RUNNING;
  if (runs.some(r => FAILED.has(r.co))) return CODE.FAIL;
  if (runs.some(r => r.co === 'success')) return runs.some(r => r.co === 'success' && r.n > 1) ? CODE.RETRY_PASS : CODE.PASS;
  return CODE.CANCELLED;
}

const passed = c => c === CODE.PASS || c === CODE.RETRY_PASS;

/** One repo's tile: state, hours since its newest run, pass streak, flakiness, and the last 16 commits. */
export function summarize(runs, now = Date.now()) {
  const bySha = new Map();
  for (const r of runs.slice().sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    if (!bySha.has(r.sha)) bySha.set(r.sha, []);
    bySha.get(r.sha).push(r);
  }
  // A workflow that ran more than once on a commit (a schedule, a re-run by hand) counts by its newest run.
  // Each list is newest first, so the first run of a workflow is its newest.
  const latest = all => all.filter((r, i) => all.findIndex(q => (q.wf ?? q.name) === (r.wf ?? r.name)) === i);
  const commits = [...bySha.entries()].map(([sha, all]) => ({ sha, all, rs: latest(all) })).map(({ sha, all, rs }) => ({
    sha,
    code: commitCode(rs),
    failing: rs.filter(r => FAILED.has(r.co)).map(r => r.name).filter(Boolean),
    at: Math.max(...all.map(r => Date.parse(r.at))),
    up: Math.max(...rs.map(r => Date.parse(r.up ?? r.at))),
    url: rs[0].url,
  }));
  if (!commits.length) return { state: CODE.NONE, age: 0, streak: 0, flake: 0, history: Array(HISTORY).fill(CODE.NONE), commits: 0, failing: [], last: null };

  const newest = commits[0];
  const age = Math.max(0, (now - (newest.code === CODE.RUNNING ? newest.at : newest.up)) / 3.6e6);

  let streak = 0;
  for (const c of commits) {
    if (c.code === CODE.RUNNING && streak === 0) continue;
    if (!passed(c.code)) break;
    streak++;
  }

  // Flaky: a pass that needed a retry, or one failure with passes on both sides of it.
  const done = commits.filter(c => c.code !== CODE.RUNNING && c.code !== CODE.NONE).slice(0, 30);
  let odd = done.filter(c => c.code === CODE.RETRY_PASS).length;
  for (let i = 1; i < done.length - 1; i++) {
    if (done[i].code === CODE.FAIL && passed(done[i - 1].code) && passed(done[i + 1].code)) odd++;
  }
  const flake = done.length ? Math.min(1, (odd / done.length) * 3) : 0;

  const history = commits.slice(0, HISTORY).map(c => c.code).reverse();
  while (history.length < HISTORY) history.unshift(CODE.NONE);

  return { state: newest.code, age, streak, flake, history, commits: commits.length, failing: [...new Set(newest.failing)], last: { sha: newest.sha, url: newest.url, at: new Date(newest.up).toISOString() } };
}

const ORDER = { [CODE.FAIL]: 0, [CODE.RUNNING]: 1, [CODE.RETRY_PASS]: 2, [CODE.PASS]: 2, [CODE.CANCELLED]: 3, [CODE.NONE]: 4 };

/** Failing first, then running, then passing; inside each, the most recent first. */
export function order(tiles) {
  return tiles.slice().sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.age - b.age || a.name.localeCompare(b.name));
}

/** A public repo, and only a public one. The page never shows anything else. */
export const shown = repo => repo && repo.private === false && !repo.archived && !repo.fork && repo.visibility !== 'private' && repo.visibility !== 'internal';

/** The values the stage hands to COBSTAT.cob, by COBOL name. */
export function frameValues(tiles) {
  const n = Math.min(tiles.length, MAX_REPOS);
  const repo = new Float32Array(MAX_REPOS * 4), history = new Float32Array(MAX_REPOS * HISTORY);
  const names = [];
  for (let i = 0; i < MAX_REPOS; i++) {
    const t = tiles[i];
    if (i < n) {
      repo.set([t.state, t.age, t.streak, t.flake], i * 4);
      history.set(t.history, i * HISTORY);
    }
    names.push(((i < n ? t.name : '') + ' '.repeat(NAME_LEN)).slice(0, NAME_LEN));
  }
  // REPO-NAME OCCURS 96: one string for each occurrence. (A single string would fill only the first.)
  return { 'TILE-COUNT': n, 'REPO-TABLE': repo, 'HISTORY-TABLE': history, 'REPO-NAME': names };
}

/** What a screen reader says for a tile. */
export function describe(t) {
  const ago = t.state === CODE.NONE ? '' : `, last run ${humanAge(t.age)} ago`;
  const streak = t.streak ? `, ${t.streak} passing commit${t.streak === 1 ? '' : 's'} in a row` : '';
  const flaky = t.flake >= 0.15 ? ', flaky lately' : '';
  const which = t.failing?.length ? ` (${t.failing.join(', ')})` : '';
  return `${t.name}: ${WORDS[t.state]}${which}${ago}${streak}${flaky}`;
}

export function humanAge(hours) {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} days`;
}
