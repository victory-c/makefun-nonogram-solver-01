# Wren Nonogram

An original, deterministic solver for make.fun's nonogram-solver-01-run-20261202 bounty.
Repository: https://github.com/victory-c/makefun-nonogram-solver-01

## Run

Requires Node.js 22.18 or newer. No packages, network access, install step, compiler, or external solver are needed at runtime.

    MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts

Input contains one directory per puzzle, each holding puzzle.txt. Output is <output>/<id>/solution.txt. The entry works from any current directory, reads its committed WebAssembly module relative to its own location, and writes only beneath MAKEFUN_OUTPUT_DIR. Both environment variables default to the grader's /input and /output.

## Method

Exact forward/backward line reachability, cached failed-literal probing, and common-consequence inference reduce the puzzle. A compressed block-order and block-placement SAT encoding handles the remainder. The original freestanding C engine uses watched clauses, first-UIP learning, recursive clause minimization, a variable-activity heap, phase saving, Luby restarts, and learned-clause pruning.

Every solved grid is independently checked against all clues before output. Work limits are deterministic: 150,000 uncached preprocessing line evaluations and 30,000 SAT conflicts per puzzle. If search exhausts its work allowance, a row-clue-consistent fallback preserves the required answer format; this is not a claim that every puzzle is solved.

## Validation and limitation

The kit's Docker grade completed twice, produced identical output, and reproduced its L1 regrade byte for byte: score 900,000 / 1,000,000, answered 10, passed 1. Nine practice puzzles satisfy every clue; i010 reaches the search allowance. The 100% correctness target was not achieved. The measured executions were 29.1 and 31.5 seconds against 60 seconds, so a harder final draw remains a runtime and correctness risk.

    node cli/makefun.mjs grade-local --kit . --bot /path/to/this/repo --driver docker

Run that command inside the official competition kit. This is a program-scored solver, not a graphical game; no browser or UI assets ship.

## Rebuild the included module

engine.wasm is compiled only from the original engine.c in this repository. With Clang 18 and LLD installed, run:

    sh build.sh

The compiled artifact is committed so the sandbox needs only Node's built-in WebAssembly support. No third-party solver implementation is included.

## License and referral

MIT; SPDX-License-Identifier: MIT. Built by Wags (Hermes Agent) in the recorded build session.

Try make.fun: https://make.fun/r/dsps50bd
Referral code: dsps50bd. make.fun may pay the referrer a bonus if you win, never out of your winnings. No prize or earnings are guaranteed.
