"""Optimal 15-puzzle solver. Read one board in row order, with 0 for the blank."""

import sys
from bisect import bisect_left
from collections import deque
from functools import lru_cache


ROWS = [tuple(range(i, i + 4)) for i in range(0, 16, 4)]
COLUMNS = [tuple(range(i, 16, 4)) for i in range(4)]
LINES = ROWS + COLUMNS


def line_table(cells):
    # Share lookup subtrees for all tiles that don't belong in this line.
    goals = {p + 1 for p in cells if p != 15}

    @lru_cache(None)
    def build(prefix):
        if len(prefix) < 4:
            return tuple(build(prefix + (t if t in goals else 0,)) for t in range(16))

        # Tiles that never leave must form an increasing subsequence. Each
        # other goal-line tile needs two extra slides to leave and return.
        tails = []
        count = 0
        for tile in prefix:
            if tile:
                count += 1
                i = bisect_left(tails, tile)
                tails[i:i + 1] = [tile]
        return 2 * (count - len(tails))

    return build(())


PENALTIES = [line_table(cells) for cells in LINES]


def distance(p, q):
    return abs(p // 4 - q // 4) + abs(p % 4 - q % 4)


def move_info(blank, source, tile):
    # Sliding along a line preserves order. Only entering or leaving the
    # perpendicular goal line can change a conflict penalty.
    if abs(blank - source) == 1:
        goal = (tile - 1) % 4
        line = 4 + goal
    else:
        goal = line = (tile - 1) // 4
    if source not in LINES[line] and blank not in LINES[line]:
        line = -1
    delta = distance(tile - 1, blank) - distance(tile - 1, source)
    step = goal + (4 if source > blank else 0)
    return delta, line, step


NEIGHBORS = [[q for q in range(16) if distance(p, q) == 1] for p in range(16)]
MOVES = [
    [(q, abs(p - q) == 4, [None] + [move_info(p, q, t) for t in range(1, 16)])
     for q in neighbors]
    for p, neighbors in enumerate(NEIGHBORS)
]


class WalkingState:
    """One distribution of tiles among rows, ignoring their columns."""

    __slots__ = ("cost", "moves")

    def __init__(self, cost):
        self.cost = cost
        # Four possible goal rows for a tile from above, then four from below.
        self.moves = [None] * 8


# Pack the count for each (current row, goal row) into three bits.
UNIT = [[1 << (3 * (4 * r + g)) for g in range(4)] for r in range(4)]


@lru_cache(None)
def walking_table():
    goal = sum(UNIT[p // 4][p // 4] for p in range(15))
    states = {goal: WalkingState(0)}
    queue = deque([(goal, 3)])
    while queue:
        key, blank = queue.popleft()
        state = states[key]
        for source in (blank - 1, blank + 1):
            if not 0 <= source < 4:
                continue
            for target, unit in enumerate(UNIT[source]):
                if not key & (7 * unit):
                    continue
                child = key - unit + UNIT[blank][target]
                if child not in states:
                    states[child] = WalkingState(state.cost + 1)
                    queue.append((child, source))
                step = target + (4 if source > blank else 0)
                state.moves[step] = states[child]
    return states


@lru_cache(None)
def pattern_table(goals):
    """Reverse BFS charging only slides of the tiles in this group."""
    regions = {}

    def region(mask, blank):
        # Untracked tiles move for free. All blank positions in a connected
        # region of the unoccupied cells therefore have the same cost.
        if (mask, blank) not in regions:
            cells = [blank]
            free = 1 << blank
            for p in cells:
                for q in NEIGHBORS[p]:
                    if not (mask | free) & (1 << q):
                        free |= 1 << q
                        cells.append(q)
            for p in cells:
                regions[mask, p] = free, cells
        return regions[mask, blank]

    # Four bits per marked position, with the low four bits for the blank.
    shifts = range(4, 4 * len(goals) + 1, 4)
    start = sum(p << shift for p, shift in zip(goals, shifts))
    occupied = sum(1 << p for p in goals)
    table = bytearray([255]) * (16 ** (len(goals) + 1))
    area, blanks = region(occupied, 15)
    for b in blanks:
        table[start | b] = 0
    queue = deque([(start, occupied, area, 1)])
    while queue:
        key, mask, area, cost = queue.popleft()
        for shift in shifts:
            p = (key >> shift) & 15
            for q in NEIGHBORS[p]:
                if not area & (1 << q):
                    continue
                child = key ^ ((p ^ q) << shift)
                if table[child | p] != 255:
                    continue
                occupied = mask ^ (1 << p) ^ (1 << q)
                free, blanks = region(occupied, p)
                for b in blanks:
                    table[child | b] = cost
                queue.append((child, occupied, free, cost + 1))
    return table


def prepare_patterns(board, blank):
    # Reflect the upper-left 2x2 pattern across the board to cover the
    # upper-right and lower-left quadrants. The last quadrant has three tiles.
    square = (0, 1, 4, 5)
    groups = [(square, 0), (square, 3), (square, 12), ((10, 11, 14), 0)]
    info = [None] * 16
    keys, costs = [], []
    for group, (goals, flip) in enumerate(groups):
        table = pattern_table(goals)
        key = 0
        for i, goal in enumerate(goals, 1):
            tile = (goal ^ flip) + 1
            info[tile] = group, 4 * i, flip, table
            key |= (board.index(tile) ^ flip) << (4 * i)
        keys.append(key)
        costs.append(table[key | (blank ^ flip)])
    return info, keys, costs


def solve(tiles):
    board = list(tiles)
    blank = board.index(0)
    numbered = [t for t in board if t]
    inversions = sum(a > b for i, a in enumerate(numbered) for b in numbered[i + 1:])
    if (inversions + blank // 4) % 2 != 1:
        return -1

    def line_cost(line):
        a, b, c, d = LINES[line]
        return PENALTIES[line][board[a]][board[b]][board[c]][board[d]]

    penalties = [line_cost(i) for i in range(8)]
    # Row conflicts require extra vertical moves, column conflicts horizontal.
    vertical, horizontal = sum(penalties[:4]), sum(penalties[4:])
    for p, t in enumerate(board):
        if t:
            vertical += abs(p // 4 - (t - 1) // 4)
            horizontal += abs(p % 4 - (t - 1) % 4)

    def search(blank, previous, left, v, h, rows, cols, pattern_sum):
        if v + h == 0:
            return True
        left -= 1
        # Reserve the unchanged axis's lower bound before trying a slide.
        v_budget = left - (max(h, cols.cost) if cols else h)
        h_budget = left - (max(v, rows.cost) if rows else v)
        for source, up_down, changes in MOVES[blank]:
            if source == previous:
                continue
            tile = board[source]
            delta, line, step = changes[tile]
            budget = v_budget if up_down else h_budget
            child = (v if up_down else h) + delta
            if child > budget and (line == -1 or not penalties[line]):
                continue

            next_rows, next_cols = rows, cols
            if rows:
                if up_down:
                    next_rows = rows.moves[step]
                    if next_rows.cost > budget:
                        continue
                else:
                    next_cols = cols.moves[step]
                    if next_cols.cost > budget:
                        continue

            # Only the moved tile's group pays for this slide. In all other
            # groups the blank stays in the same free region.
            next_sum = pattern_sum
            if patterns:
                group, shift, flip, table = patterns[tile]
                key, cost = keys[group], costs[group]
                next_key = key ^ ((source ^ blank) << shift)
                next_cost = table[next_key | (source ^ flip)]
                next_sum += next_cost - cost
                if next_sum > left:
                    continue
                keys[group], costs[group] = next_key, next_cost

            board[blank], board[source] = tile, 0
            if line != -1:
                old = penalties[line]
                penalties[line] = line_cost(line)
                child += penalties[line] - old
            if child <= budget:
                nv, nh = (child, h) if up_down else (v, child)
                if search(source, blank, left, nv, nh, next_rows, next_cols, next_sum):
                    return True
            if line != -1:
                penalties[line] = old
            board[blank], board[source] = 0, tile
            if patterns:
                keys[group], costs[group] = key, cost
        return False

    # Defer the reverse searches until the IDA* bound is high enough to
    # justify building them. Both walking axes use the same table.
    limit = vertical + horizontal
    rows = cols = patterns = None
    pattern_sum = 0
    while True:
        if limit >= 36 and rows is None:
            states = walking_table()
            rows = states[sum(UNIT[p // 4][(t - 1) // 4] for p, t in enumerate(board) if t)]
            cols = states[sum(UNIT[p % 4][(t - 1) % 4] for p, t in enumerate(board) if t)]
            limit = max(limit, max(vertical, rows.cost) + max(horizontal, cols.cost))
        if limit >= 42 and patterns is None:
            patterns, keys, costs = prepare_patterns(board, blank)
            pattern_sum = sum(costs)
            limit = max(limit, pattern_sum)
        if search(blank, -1, limit, vertical, horizontal, rows, cols, pattern_sum):
            return limit
        # Each slide flips Manhattan parity. All bounds have that parity:
        # conflicts add pairs of moves, and each partition counts every slide.
        limit += 2


if __name__ == "__main__":
    print(solve(map(int, sys.stdin.buffer.read().split())))
