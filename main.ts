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

function feasible(cells, runs) {
  const n = cells.length, stride = n + 1;
  let reach = new Uint8Array(stride); reach[0] = 1;
  const bad = new Int32Array(stride);
  for (let x = 0; x < n; x++) bad[x + 1] = bad[x] + (cells[x] === 1);
  for (let k = 0; k <= runs.length; k++) {
    const next = new Uint8Array(stride);
    for (let x = 0; x <= n; x++) if (reach[x]) {
      if (x < n && cells[x] !== 2) reach[x + 1] = 1;
      if (k < runs.length) {
        const y = x + runs[k];
        if (y <= n && bad[x] === bad[y] && (y === n || cells[y] !== 2)) next[Math.min(n, y + 1)] = 1;
      }
    }
    if (k === runs.length) return !!reach[n];
    reach = next;
  }
}

// Conflict-driven search. A line acts as a lazy clause generator;
// explanations are minimized only when conflict analysis needs them.
function cdcl(w, h, paths, clues) {
  const n = w * h, grid = new Uint8Array(n), levels = new Int32Array(n);
  const reasons = new Array(n), phase = new Uint8Array(n).fill(2);
  const activity = new Float64Array(n), watches = Array.from({length: 2 * n}, () => []);
  const trail = [], limits = [], pending = new Uint8Array(w + h);
  const caches = paths.map(() => new Map());
  function evaluate(cells, k) {
    const key = cells.join(''), cache = caches[k];
    if (cache.has(key)) return cache.get(key);
    const result = line(cells, clues[k]);
    if (cache.size > 512) cache.clear();
    cache.set(key, result); return result;
  }
  let dirty = [], head = 0, depth = 0, increment = 1, conflicts = 0;
  let restart = 100, sinceRestart = 0;
  const mark = k => { if (!pending[k]) { pending[k] = 1; dirty.push(k); } };
  const literal = p => 2 * p + grid[p] - 1;
  const truth = l => grid[l >> 1] === (l & 1) + 1;
  function enqueue(l, reason) {
    const p = l >> 1;
    if (grid[p]) return truth(l);
    grid[p] = (l & 1) + 1; levels[p] = depth; reasons[p] = reason;
    phase[p] = grid[p]; trail.push(l);
    mark(Math.floor(p / w)); mark(h + p % w);
    return true;
  }
  function propagate() {
    while (head < trail.length || dirty.length) {
      while (head < trail.length) {
        const falseLit = trail[head++] ^ 1, list = watches[falseLit];
        for (let i = 0; i < list.length;) {
          const c = list[i];
          if (c[0] !== falseLit) [c[0], c[1]] = [c[1], c[0]];
          if (truth(c[1])) { i++; continue; }
          let j = 2;
          while (j < c.length && grid[c[j] >> 1] && !truth(c[j])) j++;
          if (j < c.length) {
            [c[0], c[j]] = [c[j], c[0]];
            list[i] = list[list.length - 1]; list.pop();
            watches[c[0]].push(c);
          } else {
            if (!enqueue(c[1], c)) return c;
            i++;
          }
        }
      }
      if (!dirty.length) break;
      const k = dirty.pop(); pending[k] = 0;
      const path = paths[k], cells = path.map(p => grid[p]);
      const base = path.filter(p => grid[p]).map(literal);
      const result = evaluate(cells, k);
      if (!result) return {k, base, target: -1};
      for (let x = 0; x < path.length; x++) {
        const p = path[x], v = result.support[x];
        if (!grid[p] && v !== 3) enqueue(2 * p + v - 1, {k, base, target: 2 * p + v - 1});
        if (!grid[p] && !conflicts) {
          const pr = result.probability[x];
          activity[p] += Math.abs(pr - 0.5) * 0.001;
          phase[p] = pr > 0.5 ? 2 : 1;
        }
      }
    }
    return null;
  }
  function explain(reason) {
    if (Array.isArray(reason)) return reason;
    if (reason.clause) return reason.clause;
    const {k, base, target} = reason, path = paths[k];
    const cells = new Uint8Array(path.length), indexes = new Map(path.map((p, x) => [p, x]));
    for (const l of base) cells[indexes.get(l >> 1)] = (l & 1) + 1;
    if (target >= 0) cells[indexes.get(target >> 1)] = ((target ^ 1) & 1) + 1;
    const keep = [];
    for (const l of [...base].sort((a, b) => levels[a >> 1] - levels[b >> 1])) {
      const x = indexes.get(l >> 1), v = cells[x]; cells[x] = 0;
      if (feasible(cells, clues[k])) { cells[x] = v; keep.push(l ^ 1); }
    }
    reason.clause = target < 0 ? keep : [target, ...keep];
    return reason.clause;
  }
  function backtrack(to) {
    const stop = limits[to];
    for (let i = trail.length - 1; i >= stop; i--) {
      const p = trail[i] >> 1; grid[p] = 0; reasons[p] = null; levels[p] = 0;
    }
    trail.length = stop; limits.length = to; depth = to; head = stop;
    dirty = []; pending.fill(0);
  }
  for (let k = 0; k < paths.length; k++) mark(k);
  let deferred = null;
  while (true) {
    let conflict = deferred ?? propagate(); deferred = null;
    if (conflict) {
      conflicts++; sinceRestart++;
      if (!depth) return null;
      const seen = new Uint8Array(n), learned = [0];
      let open = 0, index = trail.length - 1, pivot = -1;
      do {
        for (const l of explain(conflict)) {
          const p = l >> 1;
          if (p === (pivot >> 1) || seen[p] || !levels[p]) continue;
          seen[p] = 1; activity[p] += increment;
          if (levels[p] === depth) open++; else learned.push(l);
        }
        while (index >= 0 && !seen[trail[index] >> 1]) index--;
        if (index < 0) throw Error('Invalid conflict explanation');
        pivot = trail[index--]; seen[pivot >> 1] = 0; open--;
        conflict = reasons[pivot >> 1];
      } while (open > 0);
      learned[0] = pivot ^ 1;
      let back = 0, second = 1;
      for (let i = 1; i < learned.length; i++) if (levels[learned[i] >> 1] > back) {
        back = levels[learned[i] >> 1]; second = i;
      }
      if (learned.length > 1) [learned[1], learned[second]] = [learned[second], learned[1]];
      backtrack(back);
      if (learned.length > 1) { watches[learned[0]].push(learned); watches[learned[1]].push(learned); }
      enqueue(learned[0], learned);
      increment /= 0.95;
      if (increment > 1e100) { for (let p = 0; p < n; p++) activity[p] *= 1e-100; increment *= 1e-100; }
      continue;
    }
    if (depth && sinceRestart >= restart) {
      backtrack(0); sinceRestart = 0; restart = Math.min(2000, Math.floor(restart * 1.5));
      continue;
    }
    const candidates = [];
    for (let p = 0; p < n; p++) if (!grid[p]) candidates.push(p);
    if (!candidates.length) return grid;
    candidates.sort((a, b) => activity[b] - activity[a] || a - b);
    let best = candidates[0], score = -1, value = phase[best];
    const parent = depth, start = trail.length;
    for (const p of candidates.slice(0, 48)) {
      const counts = [];
      for (let v = 1; v <= 2; v++) {
        limits.push(trail.length); depth++;
        enqueue(2 * p + v - 1, null);
        deferred = propagate();
        if (deferred) break;
        if (trail.length === n) return grid;
        counts.push(trail.length - start);
        backtrack(parent);
      }
      if (deferred) break;
      const merit = counts[0] * counts[1];
      if (merit > score) { score = merit; best = p; value = counts[0] < counts[1] ? 1 : 2; }
    }
    if (deferred) continue;
    limits.push(trail.length); depth++;
    enqueue(2 * best + value - 1, null);
  }
}

function solve(text) {
  const lines = text.trim().split('\n').map(s => s.trim().split(/\s+/).map(Number));
  const [w, h] = lines.shift(), clues = lines.map(a => a.filter(v => v > 0));
  const paths = Array.from({length: w + h}, (_, k) => k < h
    ? Array.from({length: w}, (_, x) => k * w + x)
    : Array.from({length: h}, (_, y) => y * w + k - h));
  const grid = cdcl(w, h, paths, clues);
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
