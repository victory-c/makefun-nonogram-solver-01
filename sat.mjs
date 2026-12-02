// SPDX-License-Identifier: MIT
import {prepare} from './lines.mjs';
import {sat} from './wasm.mjs';
// S(k,x): block k starts at or before x; P(k,x): it starts exactly at x.
export function nonogram(w, h, paths, clues) {
  let variables = w * h + 1;
  const clauses = [], activity = Array(variables).fill(0.000001), phase = Array(variables).fill(1);
  const add = (...values) => {
    if (values.includes(1)) return;
    const c = [...new Set(values.filter(l => l !== 0))];
    if (!c.some(l => c.includes(l ^ 1))) clauses.push(c);
  };
  const {grid, domains} = prepare(w, h, paths, clues);
  if (grid.every(Boolean)) return grid;
  for (let p = 0; p < grid.length; p++) if (grid[p]) add(2 * (p + 1) + grid[p] - 1);
  for (let k = 0; k < paths.length; k++) {
    const path = paths[k], runs = clues[k], n = path.length, m = runs.length, order = [];
    for (let j = 0; j < m; j++) {
      const domain = domains[k][j], starts = [];
      for (let i = 0; i + 1 < domain.length; i++) {
        const v = variables++; starts[i] = 2 * v + 1;
        activity[v] = 0.00001 * runs[j] / domain.length;
        phase[v] = i >= domain.length / 2 ? 1 : 0;
      }
      order[j] = Array.from({length: n + 1}, (_, x) => {
        let i = 0; while (i < domain.length && domain[i] <= x) i++;
        return i === 0 ? 0 : i === domain.length ? 1 : starts[i - 1];
      });
    }
    const s = (j, x) => x < 0 ? 0 : x > n ? 1 : order[j][x];
    for (let j = 0; j < m; j++) for (let x = 0; x < n; x++) {
      add(s(j, x) ^ 1, s(j, x + 1));
      if (j + 1 < m) add(s(j + 1, x + runs[j] + 1) ^ 1, s(j, x));
    }
    const covers = Array.from({length: n}, () => []);
    for (let j = 0; j < m; j++) {
      const choices = [];
      for (const x of domains[k][j]) {
        const p = 2 * variables++ + 1; choices.push(p); activity[p >> 1] = 0; phase[p >> 1] = 1;
        add(p ^ 1, s(j, x)); add(p ^ 1, s(j, x - 1) ^ 1); add(s(j, x) ^ 1, s(j, x - 1), p);
        for (let y = x; y < x + runs[j]; y++) { covers[y].push(p); add(p ^ 1, 2 * (path[y] + 1) + 1); }
        for (const y of [x - 1, x + runs[j]]) if (y >= 0 && y < n) add(p ^ 1, 2 * (path[y] + 1));
      }
      add(...choices);
    }
    for (let x = 0; x < n; x++) {
      const cell = 2 * (path[x] + 1) + 1; add(cell ^ 1, ...covers[x]);
      for (let j = 0; j < m; j++) add(s(j, x) ^ 1, s(j, x - runs[j]), cell);
      for (let j = 0; j <= m; j++) {
        const after = j ? s(j - 1, x - runs[j - 1]) : 1, before = j < m ? s(j, x) ^ 1 : 1;
        add(after ^ 1, before ^ 1, cell ^ 1);
      }
    }
  }
  const result = sat(variables, clauses, activity, phase);
  return result && Uint8Array.from({length: w * h}, (_, p) => result[p + 1] + 1);
}
