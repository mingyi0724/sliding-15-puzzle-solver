# Optimal 15-puzzle solver

[![make.fun](https://make.fun/badge/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012.svg)](https://make.fun/bounty/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012)
[![rank](https://make.fun/badge/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012/mingyi0724/sliding-15-puzzle-solver/rank.svg)](https://make.fun/bounty/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012)
[![reward](https://make.fun/badge/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012/mingyi0724/sliding-15-puzzle-solver/reward.svg)](https://make.fun/bounty/u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-sliding-15-puzzle-blitz-fastest-solver-15911012)

## Run

Use Node.js 22. The `.ts` entry point contains plain JavaScript and uses only the standard library. No build, downloads or saved tables are needed.

```sh
node main.ts < input.txt
```

Supply one solvable board as 16 whitespace-separated integers in row order. Zero marks the blank. The goal is 1 through 15 followed by zero. The program prints the minimum number of single-tile slides and a newline.

```text
2 3 7 4
1 5 0 8
9 6 10 12
13 14 11 15
```

This example prints `9`.

## Algorithm

Iterative deepening A* searches in order of increasing solution length. It prunes a branch when a lower bound exceeds the remaining move budget, skips immediate reversals and visits promising moves first. Every slide changes Manhattan distance by one, so the search can increase its bound by two. The first successful bound is optimal.

* **Manhattan distance and linear conflicts.** For each line, consider only the tiles already in their goal row or column. Tiles that stay in the line throughout the solution must be in increasing goal order. If there are `n` such candidates and the longest increasing subsequence has length `k`, at least `n - k` tiles must leave and return. Each costs two extra slides. Row penalties count vertical slides and column penalties count horizontal slides. This avoids overcounting overlapping conflicts.
* **Additive pattern databases.** For bounds above 26, the solver builds two tables in memory. Each tracks five numbered tiles and the blank. Slides of untracked tiles are free, so a reverse breadth-first search can treat connected blank positions as one state. A reflection reuses one table for the third group. The three groups partition all 15 tiles, so each real slide is charged exactly once. A second partition transposes the board and the tile goals.
* **Combining bounds.** The solver takes the maximum of the linear-conflict bound and the two partition sums. On each slide only one group per partition and at most one line penalty can change.

## Tests and timing

```sh
node test.mjs
node test.mjs --benchmark
```

The tests run the actual CLI, check the exact output, and use an independent bidirectional breadth-first search for two scrambled boards. They also include a 57-slide benchmark instance. A mismatch exits with a nonzero status.

The timing command generates a deterministic 300-slide walk from the goal, avoiding immediate reversals. It prints the board, solution length and wall time including process startup and table construction.

## License

MIT. See [LICENSE](LICENSE).
