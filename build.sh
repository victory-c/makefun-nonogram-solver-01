#!/bin/sh
# SPDX-License-Identifier: MIT
set -eu
cd "$(dirname "$0")"
clang --target=wasm32 -O3 -nostdlib -fno-builtin -Wl,--no-entry -Wl,--strip-all \
  -Wl,--export=get_arena -Wl,--export=get_offsets -Wl,--export=get_sizes \
  -Wl,--export=get_activity -Wl,--export=get_phase -Wl,--export=get_values \
  -Wl,--export=get_grid -Wl,--export=presolve -Wl,--export=solve -Wl,--export=get_conflicts \
  -Wl,--initial-memory=134217728 -Wl,--max-memory=268435456 -Wl,-z,stack-size=8388608 \
  engine.c -o engine.wasm
