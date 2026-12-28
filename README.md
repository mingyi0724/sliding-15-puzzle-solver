# Optimal 15-puzzle solver

[![make.fun](https://make.fun/badge/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012.svg)](https://make.fun/bounty/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012)
[![rank](https://make.fun/badge/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012/mingyi0724/sliding-15-puzzle-solver/rank.svg)](https://make.fun/bounty/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012)
[![reward](https://make.fun/badge/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012/mingyi0724/sliding-15-puzzle-solver/reward.svg)](https://make.fun/bounty/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012)

## Run

Use Python 3. The competition entry point uses only the standard library and builds any lookup tables in memory.

```sh
python3 main.py < input.txt
```

Supply one board as 16 whitespace-separated integers in row order. Zero marks the blank. The goal is 1 through 15 followed by zero. The program prints the minimum number of single-tile slides and a newline. For an unsolvable permutation it prints `-1`.

```text
2 3 7 4
1 5 0 8
9 6 10 12
13 14 11 15
```

This example prints `9`.

## Algorithm

Iterative deepening A* (IDA*) skips immediate reversals and prunes a branch when a lower bound exceeds the remaining move budget. Every slide changes Manhattan distance by one, so the search can increase its bound by two. The first successful bound is optimal.

* **Manhattan distance and linear conflicts.** For each line, consider only the tiles already in their goal row or column. Tiles that stay in the line throughout the solution must be in increasing goal order. If there are `n` such candidates and the longest increasing subsequence has length `k`, at least `n - k` tiles must leave and return. Each costs two extra slides. Row penalties count vertical slides and column penalties count horizontal slides. This avoids overcounting overlapping conflicts.
* **Walking distance.** At a search bound of 36 or more, the solver builds a table that counts tiles by current row and goal row. A reverse breadth-first search gives a lower bound on vertical slides. The same table works for columns and horizontal slides. For each direction the solver takes the larger of walking distance and Manhattan distance with conflict penalties, then adds the two directions.
* **Additive pattern databases.** At a bound of 42 or more, the solver also checks the sum of four disjoint tile groups, one per 2×2 quadrant. Reflections let the three four-tile groups share a table. The quadrant containing the goal blank uses a three-tile table. Each table charges only slides of its own tiles, so each real slide counts once in the sum.

## Tests

```sh
python3 test_main.py
```

The Python tests check exact CLI output for the example, the solved board, mixed whitespace, two scrambles, a 57-slide benchmark and an unsolvable board.

## Node.js reference

The original solver and its tests are still available with Node.js 22 or later.

```sh
node main.ts < input.txt
node test.mjs
node test.mjs --benchmark
```

The Node.js tests use an independent bidirectional breadth-first search to verify the two scrambles.

The timing command generates a deterministic 300-slide walk from the goal, avoiding immediate reversals. It prints the board, solution length and wall time including process startup and table construction.

## License

MIT. See [LICENSE](LICENSE).
