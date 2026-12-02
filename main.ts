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
  const grid = nonogram(w, h, paths, clues);
  if (!grid) throw Error('No solution: ' + id);
  const answer = Array.from({length: h}, (_, y) =>
    Array.from(grid.subarray(y * w, (y + 1) * w), v => v === 2 ? '#' : '.').join('')).join('\n') + '\n';
  mkdirSync(join(output, id), {recursive: true});
  writeFileSync(join(output, id, 'solution.txt'), answer);
}
