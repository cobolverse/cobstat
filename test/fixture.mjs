// A made-up snapshot with every kind of tile in it, for tests and for trying the
// page without GitHub (open index.html?fixture). The repo names are invented.
const H = 3.6e6;

function runs(seed, pattern, now) {
  // pattern: newest first, one letter a commit. p pass, f fail, r running,
  // c cancelled, R passed after a retry.
  return [...pattern].flatMap((ch, i) => {
    const at = new Date(now - (i * (6 + (seed % 5)) + seed % 3 + 0.4) * H).toISOString();
    const up = new Date(Date.parse(at) + 4 * 60e3).toISOString();
    const sha = `${seed.toString(16).padStart(4, '0')}${i.toString(16).padStart(36, '0')}`;
    const base = { sha, br: 'main', ev: 'push', at, up, url: `https://github.com/example/run/${seed}/${i}` };
    const run = (wf, st, co, n = 1) => ({ ...base, wf, name: wf, st, co, n });
    switch (ch) {
      case 'p': return [run('test', 'completed', 'success'), run('lint', 'completed', 'success')];
      case 'f': return [run('test', 'completed', 'failure'), run('lint', 'completed', 'success')];
      case 'r': return [run('test', 'in_progress', null), run('lint', 'completed', 'success')];
      case 'c': return [run('test', 'completed', 'cancelled')];
      case 'R': return [run('test', 'completed', 'success', 2)];
      default: return [];
    }
  });
}

export function fixture(now = Date.now()) {
  const spec = [
    ['parser-core', 'ppppppppppppppppppppppp'],
    ['copybook-lab', 'fpppppppppp'],
    ['batch-runner', 'rpppppfpppp'],
    ['decimal-forge', 'pRpfpRppfpRp'],
    ['mainframe-lint', 'pppp'],
    ['screen-section', 'ffpppp'],
    ['jcl-sketch', 'cppp'],
    ['legacy-notes', ''],
    ['report-writer', 'pppppppppppppppppppppppppppppppppp'],
    ['vsam-mock', 'pfpfpfpf'],
    ['picture-clause', 'rfppp'],
    ['the-longest-name-yet', 'pp'],
  ];
  return {
    version: 1,
    org: 'example',
    generated_at: new Date(now).toISOString(),
    fixture: true,
    repos: spec.map(([name, pattern], i) => ({
      name, url: `https://github.com/example/${name}`, branch: 'main', private: false, description: '',
      pushed_at: new Date(now - i * H).toISOString(), runs: runs(i + 1, pattern, now),
    })),
  };
}
