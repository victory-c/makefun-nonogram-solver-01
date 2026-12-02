// SPDX-License-Identifier: MIT
import {prepare} from './lines.mjs';
import {sat} from './wasm.mjs';
// Order encoding: S(k,x) means block k starts at or before position x.
// Every cell lies in exactly one block or gap. Those two interval tests
// connect the order variables directly to the shared row/column cell.
export function nonogram(w, h, paths, clues) {
  let variables = w * h + 1;
  const clauses = [], activity = Array(variables).fill(0.000001), phase = Array(variables).fill(1);
  const add = (...values) => {
    if (values.includes(1)) return;
    const c = [...new Set(values.filter(l => l !== 0))];
    if (c.some(l => c.includes(l ^ 1))) return;
    clauses.push(c);
  };
  const {grid, domains} = prepare(w, h, paths, clues);
  if (grid.every(Boolean)) return grid;
  for (let p = 0; p < grid.length; p++) if (grid[p]) add(2 * (p + 1) + grid[p] - 1);
  for (let k = 0; k < paths.length; k++) {
    const path = paths[k], runs = clues[k], n = path.length, m = runs.length;
    const order = [];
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
    for (let j = 0; j < m; j++) {
      for (let x = 0; x < n; x++) {
        add(s(j, x) ^ 1, s(j, x + 1));
        if (j + 1 < m) add(s(j + 1, x + runs[j] + 1) ^ 1, s(j, x));
      }
    }
    const covers = Array.from({length: n}, () => []);
    for (let j = 0; j < m; j++) {
      const choices = [];
      for (const x of domains[k][j]) {
        const p = 2 * variables++ + 1; choices.push(p);
        activity[p >> 1] = 0; phase[p >> 1] = 1;
        add(p ^ 1, s(j, x)); add(p ^ 1, s(j, x - 1) ^ 1);
        add(s(j, x) ^ 1, s(j, x - 1), p);
        for (let y = x; y < x + runs[j]; y++) {
          covers[y].push(p); add(p ^ 1, 2 * (path[y] + 1) + 1);
        }
        for (const y of [x - 1, x + runs[j]]) if (y >= 0 && y < n) add(p ^ 1, 2 * (path[y] + 1));
      }
      add(...choices);
    }
    for (let x = 0; x < n; x++) {
      const cell = 2 * (path[x] + 1) + 1;
      add(cell ^ 1, ...covers[x]);
      for (let j = 0; j < m; j++) add(s(j, x) ^ 1, s(j, x - runs[j]), cell);
      for (let j = 0; j <= m; j++) {
        const after = j ? s(j - 1, x - runs[j - 1]) : 1;
        const before = j < m ? s(j, x) ^ 1 : 1;
        add(after ^ 1, before ^ 1, cell ^ 1);
      }
    }
  }
  const result = sat(variables, clauses, activity, phase);
  return result && Uint8Array.from({length: w * h}, (_, p) => result[p + 1] + 1);
}

export function referenceSat(n, clauses, initial, saved) {
  const values = new Int8Array(n).fill(-1), levels = new Int32Array(n);
  const reasons = new Array(n), activity = Float64Array.from(initial), phase = Uint8Array.from(saved);
  const watches = Array.from({length: 2 * n}, () => []);
  const trail = [], limits = [], heap = [], positions = new Int32Array(n).fill(-1);
  let head = 0, depth = 0, increment = 1, conflicts = 0;
  const better = (a, b) => activity[a] > activity[b] || activity[a] === activity[b] && a < b;
  function up(p) {
    const v = heap[p];
    while (p > 0) {
      const parent = (p - 1) >> 1;
      if (!better(v, heap[parent])) break;
      heap[p] = heap[parent]; positions[heap[p]] = p; p = parent;
    }
    heap[p] = v; positions[v] = p;
  }
  function insert(v) { if (positions[v] < 0) { positions[v] = heap.length; heap.push(v); up(heap.length - 1); } }
  function pop() {
    const v = heap[0], last = heap.pop(); positions[v] = -1;
    if (heap.length) {
      let p = 0;
      while (2 * p + 1 < heap.length) {
        let child = 2 * p + 1;
        if (child + 1 < heap.length && better(heap[child + 1], heap[child])) child++;
        if (!better(heap[child], last)) break;
        heap[p] = heap[child]; positions[heap[p]] = p; p = child;
      }
      heap[p] = last; positions[last] = p;
    }
    return v;
  }
  const truth = l => values[l >> 1] === (l & 1);
  function enqueue(l, reason) {
    const v = l >> 1;
    if (values[v] >= 0) return truth(l);
    values[v] = l & 1; levels[v] = depth; reasons[v] = reason;
    phase[v] = l & 1; trail.push(l); return true;
  }
  for (let v = 1; v < n; v++) insert(v);
  enqueue(1, null);
  for (const c of clauses) {
    if (!c.length) return null;
    if (c.length === 1) { if (!enqueue(c[0], c)) return null; }
    else { watches[c[0]].push(c); watches[c[1]].push(c); }
  }
  function propagate() {
    while (head < trail.length) {
      const falseLit = trail[head++] ^ 1, list = watches[falseLit];
      for (let i = 0; i < list.length;) {
        const c = list[i];
        if (c.deleted) { list[i] = list[list.length - 1]; list.pop(); continue; }
        if (c[0] !== falseLit) [c[0], c[1]] = [c[1], c[0]];
        if (truth(c[1])) { i++; continue; }
        let j = 2;
        while (j < c.length && values[c[j] >> 1] >= 0 && !truth(c[j])) j++;
        if (j < c.length) {
          [c[0], c[j]] = [c[j], c[0]];
          list[i] = list[list.length - 1]; list.pop(); watches[c[0]].push(c);
        } else {
          if (!enqueue(c[1], c)) return c;
          i++;
        }
      }
    }
    return null;
  }
  function backtrack(to) {
    const stop = limits[to];
    for (let i = trail.length - 1; i >= stop; i--) {
      const v = trail[i] >> 1;
      values[v] = -1; levels[v] = 0; reasons[v] = null; insert(v);
    }
    trail.length = stop; limits.length = to; depth = to; head = stop;
  }
  function luby(i) {
    let size = 1, power = 0;
    while (size < i + 1) { size = 2 * size + 1; power++; }
    while (size - 1 !== i) { size = (size - 1) >> 1; power--; i %= size; }
    return 2 ** power;
  }
  let untilRestart = 64, restartIndex = 0;
  const learnedDB = [], seen = new Uint8Array(n);
  while (true) {
    let conflict = propagate();
    if (conflict) {
      conflicts++; untilRestart--;
      if (!depth) return null;
      const learned = [0], touched = [];
      let open = 0, index = trail.length - 1, pivot = -1;
      do {
        for (const l of conflict) {
          const v = l >> 1;
          if (v === (pivot >> 1) || seen[v] || !levels[v]) continue;
          seen[v] = 1; touched.push(v); activity[v] += increment;
          if (positions[v] >= 0) up(positions[v]);
          if (levels[v] === depth) open++; else learned.push(l);
        }
        while (index >= 0 && !seen[trail[index] >> 1]) index--;
        if (index < 0) throw Error('Invalid implication graph');
        pivot = trail[index--]; seen[pivot >> 1] = 0; open--;
        conflict = reasons[pivot >> 1];
      } while (open > 0);
      learned[0] = pivot ^ 1;
      for (const v of touched) seen[v] = 0;
      for (const l of learned) seen[l >> 1] = 1;
      let length = 1;
      const memo = new Uint8Array(n);
      function redundant(v) {
        if (!levels[v] || seen[v] || memo[v] === 2) return true;
        if (memo[v] === 3 || !reasons[v]) return false;
        for (const q of reasons[v]) if ((q >> 1) !== v && !redundant(q >> 1)) { memo[v] = 3; return false; }
        memo[v] = 2; return true;
      }
      for (let i = 1; i < learned.length; i++) {
        const l = learned[i], v = l >> 1; seen[v] = 0;
        if (redundant(v)) continue;
        seen[v] = 1; learned[length++] = l;
      }
      learned.length = length;
      for (const v of touched) seen[v] = 0;
      seen[pivot >> 1] = 0;
      let back = 0, second = 1;
      for (let i = 1; i < learned.length; i++) if (levels[learned[i] >> 1] > back) {
        back = levels[learned[i] >> 1]; second = i;
      }
      learned.lbd = new Set(learned.map(l => levels[l >> 1])).size;
      if (learned.length > 1) [learned[1], learned[second]] = [learned[second], learned[1]];
      backtrack(back);
      if (learned.length > 1) { watches[learned[0]].push(learned); watches[learned[1]].push(learned); learnedDB.push(learned); }
      enqueue(learned[0], learned);
      increment /= 0.8;
      if (increment > 1e100) { for (let v = 0; v < n; v++) activity[v] *= 1e-100; increment *= 1e-100; }
      continue;
    }
    if (untilRestart <= 0 && depth) {
      backtrack(0); untilRestart = 64 * luby(++restartIndex);
      if (learnedDB.length > 12000) {
        const locked = new Set(reasons.filter(Boolean));
        const removable = learnedDB.filter(c => !c.deleted && c.length > 2 && c.lbd > 2 && !locked.has(c));
        removable.sort((a, b) => b.lbd - a.lbd || b.length - a.length);
        for (let i = 0; i < removable.length / 2; i++) removable[i].deleted = true;
        for (let i = learnedDB.length - 1; i >= 0; i--) if (learnedDB[i].deleted) learnedDB.splice(i, 1);
      }
      continue;
    }
    while (heap.length && values[heap[0]] >= 0) pop();
    if (!heap.length) return values;
    const v = pop(); limits.push(trail.length); depth++;
    enqueue(2 * v + phase[v], null);
  }
}
