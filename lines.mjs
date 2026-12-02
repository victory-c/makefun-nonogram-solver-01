// SPDX-License-Identifier: MIT
import {engine} from './wasm.mjs';
// Forward/backward reachability on complete-block edges of a line DAG.
export function analyze(cells, runs) {
  const n = cells.length, stride = n + 1, m = runs.length;
  const f = new Uint8Array((m + 1) * stride), b = new Uint8Array(f.length);
  const bad = new Int32Array(stride), ends = new Int32Array(m * stride).fill(-1);
  for (let x = 0; x < n; x++) bad[x + 1] = bad[x] + Number(cells[x] === 1);
  for (let k = 0; k < m; k++) for (let x = 0; x <= n; x++) {
    const y = x + runs[k];
    if (y <= n && bad[x] === bad[y] && (y === n || cells[y] !== 2)) ends[k * stride + x] = Math.min(n, y + 1);
  }
  f[0] = 1;
  for (let k = 0; k <= m; k++) for (let x = 0; x <= n; x++) {
    const t = k * stride + x;
    if (!f[t]) continue;
    if (x < n && cells[x] !== 2) f[t + 1] = 1;
    if (k < m && ends[t] >= 0) f[(k + 1) * stride + ends[t]] = 1;
  }
  if (!f[m * stride + n]) return null;
  const empty = new Uint8Array(n), diff = new Int32Array(stride);
  const starts = Array.from({length: m}, () => []);
  b[m * stride + n] = 1;
  for (let k = m; k >= 0; k--) for (let x = n; x >= 0; x--) {
    const t = k * stride + x;
    if (!f[t]) continue;
    if (x < n && cells[x] !== 2 && b[t + 1]) { b[t] = 1; empty[x] = 1; }
    if (k < m && ends[t] >= 0 && b[(k + 1) * stride + ends[t]]) {
      b[t] = 1; starts[k].push(x); diff[x]++; diff[x + runs[k]]--;
      if (x + runs[k] < n) empty[x + runs[k]] = 1;
    }
  }
  let filled = 0;
  const support = Uint8Array.from({length: n}, (_, x) => { filled += diff[x]; return empty[x] | (filled > 0 ? 2 : 0); });
  return {support, starts: starts.map(a => a.reverse())};
}

export function prepare(w, h, paths, clues) {
  const packed = new Int32Array(engine.memory.buffer, engine.get_arena(), 10000);
  let offset = 0;
  for (const clue of clues) { packed[offset++] = clue.length; packed.set(clue, offset); offset += clue.length; }
  if (engine.presolve(w, h, 150000) < 0) throw Error('Inconsistent clues');
  const grid = new Uint8Array(engine.memory.buffer, engine.get_grid(), w * h).slice();
  const queue = paths.map((_, k) => k), pending = new Uint8Array(w + h).fill(1);
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q]; pending[k] = 0;
    const result = analyze(paths[k].map(p => grid[p]), clues[k]);
    if (!result) throw Error('Inconsistent clues');
    for (let x = 0; x < paths[k].length; x++) {
      const p = paths[k][x], v = result.support[x];
      if (!grid[p] && v !== 3) {
        grid[p] = v;
        const other = k < h ? h + p % w : Math.floor(p / w);
        if (!pending[other]) { pending[other] = 1; queue.push(other); }
      }
    }
  }
  return {grid, domains: paths.map((path, k) => analyze(path.map(p => grid[p]), clues[k]).starts)};
}
