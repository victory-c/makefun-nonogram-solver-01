// SPDX-License-Identifier: MIT
import {readFileSync} from 'node:fs';
export const engine = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL('./engine.wasm', import.meta.url)))).exports;
export function sat(n, clauses, activity, phase) {
  if (n >= 180000 || clauses.length >= 1000000) return null;
  const memory = engine.memory.buffer;
  const arena = new Int32Array(memory, engine.get_arena(), 12000000);
  const offsets = new Int32Array(memory, engine.get_offsets(), clauses.length);
  const sizes = new Int32Array(memory, engine.get_sizes(), clauses.length);
  let top = 0;
  for (let c = 0; c < clauses.length; c++) {
    const a = clauses[c]; offsets[c] = top; sizes[c] = a.length;
    if (top + a.length > arena.length) return null;
    arena.set(a, top); top += a.length;
  }
  new Float64Array(memory, engine.get_activity(), n).set(activity);
  new Uint8Array(memory, engine.get_phase(), n).set(phase);
  const status = engine.solve(n, clauses.length, top, 30000);
  if (status === -2) throw Error('Invalid implication graph');
  return status === 1 ? new Int8Array(memory, engine.get_values(), n).slice() : null;
}
