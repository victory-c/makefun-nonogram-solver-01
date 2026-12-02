// SPDX-License-Identifier: MIT
import {prepare} from './lines.mjs';
import {sat} from './wasm.mjs';

export function nonogram(w, h, paths, clues) {
  const {grid} = prepare(w, h, paths, clues);
  if (grid.every(Boolean)) return grid;
  let variables = w * h + 1;
  const clauses = [], activity = Array(variables).fill(0.000001), phase = Array(variables).fill(1);
  const fresh = (score = 0) => { const v = variables++; activity[v] = score; phase[v] = 1; return 2 * v + 1; };
  const add = (...c) => clauses.push(c);
  for (let p = 0; p < grid.length; p++) if (grid[p]) add(2 * (p + 1) + grid[p] - 1);
  for (let k = 0; k < paths.length; k++) {
    const path = paths[k], runs = clues[k], n = path.length, m = runs.length, stride = n + 1;
    const cells = path.map(p => grid[p]), size = (m + 1) * stride;
    const f = new Uint8Array(size), b = new Uint8Array(size), edges = Array.from({length: size}, () => []);
    const bad = new Int32Array(stride);
    for (let x = 0; x < n; x++) bad[x + 1] = bad[x] + Number(cells[x] === 1);
    for (let j = 0; j <= m; j++) for (let x = 0; x <= n; x++) {
      const t = j * stride + x;
      if (x < n && cells[x] !== 2) edges[t].push({to: t + 1, x, len: 0});
      if (j < m) {
        const y = x + runs[j];
        if (y <= n && bad[x] === bad[y] && (y === n || cells[y] !== 2)) edges[t].push({to: (j + 1) * stride + Math.min(n, y + 1), x, len: runs[j]});
      }
    }
    f[0] = 1;
    for (let t = 0; t < size; t++) if (f[t]) for (const e of edges[t]) f[e.to] = 1;
    b[size - 1] = 1;
    for (let t = size - 1; t >= 0; t--) for (const e of edges[t]) if (b[e.to]) b[t] = 1;
    const nodes = new Int32Array(size), incoming = Array.from({length: size}, () => []);
    const outgoing = Array.from({length: size}, () => []);
    const filled = Array.from({length: n}, () => []), empty = Array.from({length: n}, () => []);
    for (let t = 0; t < size; t++) if (f[t] && b[t]) nodes[t] = fresh();
    for (let t = 0; t < size; t++) if (nodes[t]) for (const e of edges[t]) if (nodes[e.to]) {
      const l = fresh(e.len ? 0.00001 * e.len / n : 0);
      incoming[e.to].push(l); outgoing[t].push(l);
      add(l ^ 1, nodes[t]); add(l ^ 1, nodes[e.to]);
      for (let y = e.x; y < e.x + e.len; y++) { filled[y].push(l); add(l ^ 1, 2 * (path[y] + 1) + 1); }
      const y = e.x + e.len;
      if (y < n) { empty[y].push(l); add(l ^ 1, 2 * (path[y] + 1)); }
    }
    add(nodes[0]); add(nodes[size - 1]);
    for (let t = 0; t < size; t++) if (nodes[t]) {
      if (t !== 0) add(nodes[t] ^ 1, ...incoming[t]);
      if (t !== size - 1) add(nodes[t] ^ 1, ...outgoing[t]);
    }
    for (let x = 0; x < n; x++) {
      const cell = 2 * (path[x] + 1) + 1;
      add(cell ^ 1, ...filled[x]); add(cell, ...empty[x]);
    }
  }
  const result = sat(variables, clauses, activity, phase);
  return result && Uint8Array.from({length: w * h}, (_, p) => result[p + 1] + 1);
}
