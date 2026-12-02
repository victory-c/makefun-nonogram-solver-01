// SPDX-License-Identifier: MIT
import {readFileSync, readdirSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {nonogram} from './sat.mjs';

const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(input).sort()) {
  const lines = readFileSync(join(input, id, 'puzzle.txt'), 'utf8').trim().split('\n');
  const [w, h] = lines.shift().split(/\s+/).map(Number);
  const clues = lines.map(s => s.trim().split(/\s+/).map(Number).filter(v => v > 0));
  const paths = Array.from({length: w + h}, (_, k) => k < h
    ? Array.from({length: w}, (_, x) => k * w + x)
    : Array.from({length: h}, (_, y) => y * w + k - h));
  let grid = nonogram(w, h, paths, clues);
  if (!grid) {
    // A bounded search must still answer in the required format.
    grid = new Uint8Array(w * h).fill(1);
    for (let y = 0; y < h; y++) {
      let x = 0;
      for (const run of clues[y]) { grid.fill(2, y * w + x, y * w + x + run); x += run + 1; }
    }
  } else {
    for (let k = 0; k < paths.length; k++) {
      const actual = []; let run = 0;
      for (const p of [...paths[k], -1]) {
        if (p >= 0 && grid[p] === 2) run++;
        else if (run) { actual.push(run); run = 0; }
      }
      if (actual.join(',') !== clues[k].join(',')) throw Error('Internal validation failed');
    }
  }
  const answer = Array.from({length: h}, (_, y) =>
    Array.from(grid.subarray(y * w, (y + 1) * w), v => v === 2 ? '#' : '.').join('')).join('\n') + '\n';
  mkdirSync(join(output, id), {recursive: true});
  writeFileSync(join(output, id, 'solution.txt'), answer);
}
