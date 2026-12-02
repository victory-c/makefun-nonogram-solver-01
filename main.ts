// SPDX-License-Identifier: MIT
import {readFileSync, readdirSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

// A line is a DAG of (next run, next cell). Edges either skip an
// empty cell or place a complete run and its mandatory separator.
function line(cells, runs) {
  const n = cells.length, stride = n + 1, m = runs.length;
  const f = new Float64Array((m + 1) * stride);
  const b = new Float64Array(f.length);
  const bad = new Int32Array(stride);
  for (let x = 0; x < n; x++) bad[x + 1] = bad[x] + (cells[x] === 1);
  const end = (k, x) => {
    const y = x + runs[k];
    return y <= n && bad[y] === bad[x] && (y === n || cells[y] !== 2)
      ? Math.min(n, y + 1) : -1;
  };
  f[0] = 1;
  for (let k = 0; k <= m; k++) for (let x = 0; x <= n; x++) {
    const t = k * stride + x, v = f[t];
    if (!v) continue;
    if (x < n && cells[x] !== 2) f[t + 1] += v;
    if (k < m) {
      const y = end(k, x);
      if (y >= 0) f[(k + 1) * stride + y] += v;
    }
  }
  const total = f[m * stride + n];
  if (!total) return null;
  b[m * stride + n] = 1;
  const empty = new Float64Array(n), diff = new Float64Array(stride);
  const possible = new Int32Array(stride);
  for (let k = m; k >= 0; k--) for (let x = n; x >= 0; x--) {
    const t = k * stride + x;
    if (!f[t]) continue;
    if (x < n && cells[x] !== 2) {
      b[t] += b[t + 1];
      empty[x] += f[t] * b[t + 1];
    }
    if (k < m) {
      const y = end(k, x);
      if (y >= 0) {
        const v = b[(k + 1) * stride + y], weight = f[t] * v;
        b[t] += v;
        if (weight > 0) { possible[x]++; possible[x + runs[k]]--; }
        diff[x] += weight;
        diff[x + runs[k]] -= weight;
        if (x + runs[k] < n) empty[x + runs[k]] += weight;
      }
    }
  }
  const support = new Uint8Array(n), probability = new Float64Array(n);
  let filled = 0, count = 0;
  for (let x = 0; x < n; x++) {
    filled += diff[x]; count += possible[x];
    const yes = count > 0, no = empty[x] > 0;
    support[x] = (no ? 1 : 0) | (yes ? 2 : 0);
    probability[x] = Math.max(0, Math.min(1, filled / total));
  }
  return {support, probability};
}

function solve(text) {
  const lines = text.trim().split('\n').map(s => s.trim().split(/\s+/).map(Number));
  const [w, h] = lines.shift(), clues = lines.map(a => a.filter(v => v > 0));
  const paths = Array.from({length: w + h}, (_, k) => k < h
    ? Array.from({length: w}, (_, x) => k * w + x)
    : Array.from({length: h}, (_, y) => y * w + k - h));
  let nodes = 0;
  const caches = paths.map(() => new Map());
  function evaluate(grid, k) {
    const cells = paths[k].map(p => grid[p]), key = cells.join('');
    const cache = caches[k];
    if (cache.has(key)) return cache.get(key);
    const result = line(cells, clues[k]);
    if (cache.size > 4000) cache.clear();
    cache.set(key, result);
    return result;
  }
  function propagate(grid, dirty) {
    const queue = [...dirty], pending = new Set(queue);
    let changed = 0;
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q]; pending.delete(k);
      const path = paths[k], result = evaluate(grid, k);
      if (!result) return -1;
      for (let x = 0; x < path.length; x++) {
        const p = path[x], v = result.support[x];
        if (!grid[p] && (v === 1 || v === 2)) {
          grid[p] = v; changed++;
          const other = k < h ? h + p % w : Math.floor(p / w);
          if (!pending.has(other)) { pending.add(other); queue.push(other); }
        }
      }
    }
    return changed;
  }
  function search(grid, dirty) {
    nodes++;
    if (propagate(grid, dirty) < 0) return null;
    const results = paths.map((_, k) => evaluate(grid, k));
    const candidates = [];
    for (let p = 0; p < grid.length; p++) if (!grid[p]) {
      const r = Math.floor(p / w), c = p % w;
      const a = results[r].probability[c], b = results[h + c].probability[r];
      candidates.push({p, score: Math.abs(a + b - 1)});
    }
    if (!candidates.length) return grid;
    candidates.sort((a, b) => b.score - a.score || a.p - b.p);
    let best, merit = -1;
    for (const {p} of candidates) {
      const dirty = [Math.floor(p / w), h + p % w];
      const states = [1, 2].map(v => { const g = grid.slice(); g[p] = v; return g; });
      const counts = states.map(g => propagate(g, dirty));
      if (counts[0] < 0 && counts[1] < 0) return null;
      if (counts[0] < 0 || counts[1] < 0) return search(states[counts[0] < 0 ? 1 : 0], []);
      const common = [];
      for (let i = 0; i < grid.length; i++) if (!grid[i] && states[0][i] && states[0][i] === states[1][i]) {
        grid[i] = states[0][i]; common.push(Math.floor(i / w), h + i % w);
      }
      if (common.length) return search(grid, [...new Set(common)]);
      const score = (counts[0] + 1) * (counts[1] + 1);
      if (score > merit) { merit = score; best = {states, counts}; }
    }
    const order = best.counts[0] < best.counts[1] ? [0, 1] : [1, 0];
    for (const k of order) {
      const answer = search(best.states[k], []);
      if (answer) return answer;
    }
    return null;
  }
  const grid = search(new Uint8Array(w * h), paths.map((_, i) => i));
  if (!grid) throw Error('No solution');
  return Array.from({length: h}, (_, y) => Array.from(grid.subarray(y * w, (y + 1) * w), v => v === 2 ? '#' : '.').join('')).join('\n') + '\n';
}
const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(input).sort()) {
  const answer = solve(readFileSync(join(input, id, 'puzzle.txt'), 'utf8'));
  mkdirSync(join(output, id), {recursive: true});
  writeFileSync(join(output, id, 'solution.txt'), answer);
}
