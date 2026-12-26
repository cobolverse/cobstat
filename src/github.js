// The GitHub REST calls cobstat makes. The page makes them with no token, so it
// only ever sees public repos; scripts/snapshot.mjs makes them with GITHUB_TOKEN.
import { shown, slimRun, defaultBranchRuns } from './model.js';

export const API = 'https://api.github.com';
export const RUNS_PER_REPO = 40;

export function client({ token = null, fetch: get = globalThis.fetch } = {}) {
  const etags = new Map();            // url -> { etag, body }: a 304 costs no rate limit
  const budget = { remaining: null, reset: null };

  async function json(path) {
    const url = path.startsWith('http') ? path : API + path;
    const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
    if (token) headers.authorization = `Bearer ${token}`;
    const seen = etags.get(url);
    if (seen) headers['if-none-match'] = seen.etag;
    const res = await get(url, { headers });
    const left = res.headers.get('x-ratelimit-remaining'), reset = res.headers.get('x-ratelimit-reset');
    if (left !== null) budget.remaining = Number(left);
    if (reset !== null) budget.reset = Number(reset) * 1000;
    if (res.status === 304 && seen) return seen.body;
    if (!res.ok) {
      const err = new Error(`GitHub answered ${res.status} for ${url.replace(API, '')}`);
      err.status = res.status;
      throw err;
    }
    const body = await res.json();
    const etag = res.headers.get('etag');
    if (etag) etags.set(url, { etag, body });
    return body;
  }

  /** Every public, unarchived, non-fork repo in the org, most recently pushed first. */
  async function publicRepos(org) {
    const out = [];
    for (let page = 1; page <= 5; page++) {
      const list = await json(`/orgs/${org}/repos?type=public&sort=pushed&per_page=100&page=${page}`);
      out.push(...list);
      if (list.length < 100) break;
    }
    return out.filter(shown).map(r => ({
      name: r.name,
      url: r.html_url,
      branch: r.default_branch,
      pushed_at: r.pushed_at,
      description: r.description ?? '',
      private: false,
    }));
  }

  /** The newest runs on a repo's default branch, slimmed. */
  async function runs(org, repo) {
    const q = new URLSearchParams({ branch: repo.branch, per_page: String(RUNS_PER_REPO), exclude_pull_requests: 'true' });
    const body = await json(`/repos/${org}/${repo.name}/actions/runs?${q}`);
    return defaultBranchRuns((body.workflow_runs ?? []).map(slimRun), repo.branch);
  }

  return { json, publicRepos, runs, budget };
}
