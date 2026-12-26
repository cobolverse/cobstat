#!/usr/bin/env node
// Writes data/snapshot.json: every public cobolverse repo and the newest runs on
// its default branch. The page starts from this file and then keeps it fresh
// from the browser. Run by .github/workflows/pages.yml every few minutes.
//
//   GITHUB_TOKEN=... node scripts/snapshot.mjs [--org cobolverse] [--out data/snapshot.json]
import fs from 'node:fs';
import path from 'node:path';
import { client } from '../src/github.js';
import { shown } from '../src/model.js';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const org = arg('org', 'cobolverse'), out = arg('out', 'data/snapshot.json');
const gh = client({ token: process.env.GITHUB_TOKEN || null });

const repos = await gh.publicRepos(org);
// Belt and braces: publicRepos already asks for public repos only.
for (const r of repos) if (!shown({ ...r, archived: false, fork: false })) throw new Error(`${r.name} is not public`);

let next = 0;
const failed = [];
async function worker() {
  while (next < repos.length) {
    const repo = repos[next++];
    try { repo.runs = await gh.runs(org, repo); }
    catch (e) { repo.runs = []; repo.error = e.status ?? 'error'; failed.push(`${repo.name}: ${e.message}`); }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

const snapshot = { version: 1, org, generated_at: new Date().toISOString(), repos };
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(snapshot));
console.log(`${repos.length} public repos, ${repos.reduce((n, r) => n + r.runs.length, 0)} runs -> ${out}` + (gh.budget.remaining !== null ? ` (${gh.budget.remaining} API calls left this hour)` : ''));
if (failed.length) console.log(`Could not read runs for:\n  ${failed.join('\n  ')}`);
