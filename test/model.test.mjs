import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, commitCode, order, frameValues, shown, CODE, HISTORY, MAX_REPOS, NAME_LEN } from '../src/model.js';
import { fixture } from './fixture.mjs';

const NOW = Date.parse('2026-12-26T19:00:00Z');
const snap = fixture(NOW);
const tile = name => ({ name, ...summarize(snap.repos.find(r => r.name === name).runs, NOW) });

test('a commit takes its worst run', () => {
  const r = (st, co, n = 1) => ({ st, co, n });
  assert.equal(commitCode([]), CODE.NONE);
  assert.equal(commitCode([r('completed', 'success'), r('in_progress', null)]), CODE.RUNNING);
  assert.equal(commitCode([r('completed', 'success'), r('completed', 'failure')]), CODE.FAIL);
  assert.equal(commitCode([r('completed', 'timed_out')]), CODE.FAIL);
  assert.equal(commitCode([r('completed', 'success', 2)]), CODE.RETRY_PASS);
  assert.equal(commitCode([r('completed', 'cancelled'), r('completed', 'skipped')]), CODE.CANCELLED);
});

test('state, streak and history read newest first', () => {
  const t = tile('copybook-lab');                    // f then ten passes
  assert.equal(t.state, CODE.FAIL);
  assert.equal(t.streak, 0);
  assert.equal(t.history.length, HISTORY);
  assert.equal(t.history.at(-1), CODE.FAIL);         // newest on the right
  assert.equal(t.history.at(-2), CODE.PASS);
  assert.equal(t.history[0], CODE.NONE);             // padded on the left
  assert.equal(tile('parser-core').streak, 23);
  assert.equal(tile('batch-runner').state, CODE.RUNNING);
  assert.equal(tile('batch-runner').streak, 5);      // a run in progress doesn't break the streak
  assert.equal(tile('legacy-notes').state, CODE.NONE);
});

test('flakiness: retries and lone failures between passes', () => {
  assert.equal(tile('parser-core').flake, 0);
  assert.ok(tile('decimal-forge').flake > 0.5);
  assert.ok(tile('vsam-mock').flake > 0.5);
  assert.equal(tile('screen-section').flake, 0);     // two failures in a row is a break, not a flake
});

test('age is hours since the newest run finished', () => {
  const t = tile('parser-core');
  assert.ok(t.age > 0 && t.age < 2, String(t.age));
});

test('failing first, then running, then passing', () => {
  const tiles = order(snap.repos.map(r => ({ name: r.name, ...summarize(r.runs, NOW) })));
  const states = tiles.map(t => t.state);
  assert.deepEqual(states.slice(0, 2), [CODE.FAIL, CODE.FAIL]);
  assert.equal(states[2], CODE.RUNNING);
  assert.equal(states.at(-1), CODE.NONE);
});

test('the values fit the COBOL tables', () => {
  const tiles = order(snap.repos.map(r => ({ name: r.name, ...summarize(r.runs, NOW) })));
  const v = frameValues(tiles);
  assert.equal(v['TILE-COUNT'], tiles.length);
  assert.equal(v['REPO-TABLE'].length, MAX_REPOS * 4);
  assert.equal(v['HISTORY-TABLE'].length, MAX_REPOS * HISTORY);
  assert.equal(v['REPO-NAME'].length, MAX_REPOS);
  assert.ok(v['REPO-NAME'].every(name => name.length === NAME_LEN));
  assert.equal(v['REPO-NAME'][1].trim(), tiles[1].name);
  const many = Array.from({ length: 150 }, (_, i) => ({ ...tiles[0], name: `r${i}` }));
  assert.equal(frameValues(many)['TILE-COUNT'], MAX_REPOS);
});

test('only public repos are shown', () => {
  assert.equal(shown({ private: false }), true);
  assert.equal(shown({ private: true }), false);
  assert.equal(shown({ private: false, visibility: 'internal' }), false);
  assert.equal(shown({ private: false, archived: true }), false);
  assert.equal(shown({ private: false, fork: true }), false);
  assert.equal(shown({}), false);
});

test('a workflow that ran again on the same commit counts by its newest run', () => {
  const run = (wf, co, minutes) => ({ sha: 'a1', wf, name: wf, ev: 'schedule', st: 'completed', co, n: 1, at: new Date(NOW - minutes * 60e3).toISOString(), up: new Date(NOW - minutes * 60e3).toISOString() });
  const fixed = summarize([run('nightly', 'failure', 120), run('nightly', 'success', 10), run('test', 'success', 200)], NOW);
  assert.equal(fixed.state, CODE.PASS);
  const broke = summarize([run('nightly', 'success', 120), run('nightly', 'failure', 10), run('test', 'success', 200)], NOW);
  assert.equal(broke.state, CODE.FAIL);
  assert.deepEqual(broke.failing, ['nightly']);
});
