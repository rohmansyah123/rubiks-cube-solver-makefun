# Rubik's Cube Solver

Entry for the make.fun competition **"Build the best Rubik's Cube solver, 6 December 2026"**
(slug: `rubiks-cube-solver-01-run-20261206`, $150, free entry).

## What it is

A pure-JavaScript (Node 22, no dependencies, no network) **Kociemba two-phase solver**
in a single file, `main.ts`.

- Reads the 10 instances from `/input/<id>/cube.txt` — each a 54-letter facelet
  string in Kociemba order (faces U, R, F, D, L, B).
- Writes `/output/<id>/solution.txt` for each — moves separated by whitespace
  (half-turn metric: `U`, `U2`, `U'`, …), each file ≤ 1,024 bytes.
- Solves all 10 cubes in ~20–30 s wall (limit 60 s), including pruning-table build.
- **Deterministic**: the search budget is counted in nodes, never wall-clock, so
  two executions write byte-identical outputs.

## Method

- Cubie representation (`cp`/`co`/`ep`/`eo`) with standard Kociemba move tables.
- Coordinates: twist (2187), flip (2048), slice (495), corner/edge permutation
  (40320 each); pruning tables built by BFS at startup.
- IDA* phase 1 (to the G1 subgroup, max depth 12) + phase 2 (max depth 18),
  with a node-count budget of 20,000,000 nodes per cube.
- **6 views**: the solver tries 3 axis rotations × normal/inverse cube and keeps
  the shortest solution found.

## Test evidence (local, Node 24, 10 random 16–18-move scrambles)

- Unit tests (move tables, pruning tables, facelet conversions, rotations): **0 failures**.
- End-to-end run on 10 generated cubes: **10/10 solved**, mean **18.7 moves**,
  all solutions valid and ≤ 1,024 bytes, two runs byte-identical.
- Estimated score on that set: **~723,000 / 1,000,000** (baseline house solver: 585,405).

## Files

- `main.ts` — the solver (single file, ~25 KB).
- `.makefun/owner.json` — entry owner wallet.
- `LICENSE` — MIT.
