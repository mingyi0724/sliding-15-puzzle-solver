'use strict';

const board = Uint8Array.from(require('node:fs').readFileSync(0, 'utf8').trim().split(/\s+/), Number);
const transpose = new Uint8Array(16);
const neighbors = [];
const neighborMask = new Uint16Array(16);
const distance = new Uint8Array(16 * 16);

for (let p = 0; p < 16; p++) {
  const x = p & 3, y = p >> 2;
  transpose[p] = (x << 2) | y;
  const list = [];
  if (x > 0) list.push(p - 1);
  if (x < 3) list.push(p + 1);
  if (y > 0) list.push(p - 4);
  if (y < 3) list.push(p + 4);
  neighbors.push(list);
  for (const q of list) neighborMask[p] |= 1 << q;
  for (let t = 1; t <= 15; t++) {
    distance[16 * t + p] = Math.abs(x - ((t - 1) & 3)) + Math.abs(y - ((t - 1) >> 2));
  }
}

// Rows 0..3, then columns 4..7. Four tile numbers form a 16-bit index.
function buildLineTable() {
  const table = new Uint8Array(8 * 65536);
  const tails = new Uint8Array(4);
  for (let line = 0; line < 8; line++) {
    for (let key = 0; key < 65536; key++) {
      let count = 0, length = 0;
      for (let i = 0; i < 4; i++) {
        const goal = ((key >> (4 * i)) & 15) - 1;
        if (goal < 0 || (line < 4 ? goal >> 2 : 4 + (goal & 3)) !== line) continue;
        count++;
        // Longest increasing subsequence of goal coordinates in this line.
        const rank = line < 4 ? goal & 3 : goal >> 2;
        let j = 0;
        while (j < length && tails[j] < rank) j++;
        tails[j] = rank;
        if (j === length) length++;
      }
      // At least count - length tiles have to leave and reenter the line.
      table[(line << 16) | key] = 2 * (count - length);
    }
  }
  return table;
}

const lineTable = buildLineTable();
function lineCost(line) {
  const start = line < 4 ? 4 * line : line - 4;
  const step = line < 4 ? 1 : 4;
  const key = board[start] | (board[start + step] << 4) |
    (board[start + 2 * step] << 8) | (board[start + 3 * step] << 12);
  return lineTable[(line << 16) | key];
}

// For each placement of five marked tiles, find the regions connected by
// zero-cost slides of unmarked tiles. Each region is a mask of blank cells.
function buildRegions() {
  const cells = new Uint16Array(65536 * 16);
  let count = 0;
  for (let mask = 1; mask < 65536; mask++) {
    let bits = 0;
    for (let m = mask; m; m &= m - 1) bits++;
    if (bits !== 5) continue;
    let free = 65535 ^ mask;
    while (free) {
      let region = 0, frontier = free & -free;
      while (frontier) {
        region |= frontier;
        const next = (frontier << 4) | (frontier >> 4) |
          ((frontier & 0x7777) << 1) | ((frontier & 0xeeee) >> 1);
        frontier = next & free & ~region;
      }
      free ^= region;
      count++;
      for (let m = region; m; m &= m - 1) {
        cells[(mask << 4) | (31 - Math.clz32(m & -m))] = region;
      }
    }
  }
  // Each occupied set admits 5! assignments of the five distinct tiles.
  return { cells, queue: new Uint32Array(count * 120) };
}

// Reverse BFS after contracting each free region. A state packs five labeled
// positions in four-bit fields, followed by the blank in the low four bits.
function buildPattern(goals, regions) {
  const { cells, queue } = regions;
  const cost = new Uint8Array(1 << 24).fill(255);
  let start = 0, occupied = 0;
  for (let i = 0; i < 5; i++) {
    start |= goals[i] << (4 * i + 4);
    occupied |= 1 << goals[i];
  }
  // Both chosen goal shapes have a connected complement.
  for (let b = 0; b < 16; b++) if (!(occupied & (1 << b))) cost[start | b] = 0;
  queue[0] = start | 15;
  let end = 1;
  for (let head = 0; head < end; head++) {
    const state = queue[head];
    const nextCost = cost[state] + 1;
    const key = state & ~15;
    const mask = (1 << ((key >> 4) & 15)) | (1 << ((key >> 8) & 15)) |
      (1 << ((key >> 12) & 15)) | (1 << ((key >> 16) & 15)) | (1 << (key >> 20));
    const region = cells[(mask << 4) | (state & 15)];
    for (let shift = 4; shift <= 20; shift += 4) {
      const from = (key >> shift) & 15;
      let targets = neighborMask[from] & region;
      while (targets) {
        const bit = targets & -targets;
        targets ^= bit;
        const to = 31 - Math.clz32(bit);
        const nextKey = key ^ ((from ^ to) << shift);
        if (cost[nextKey | from] !== 255) continue;
        queue[end++] = nextKey | from;
        const nextMask = mask ^ (1 << from) ^ bit;
        let blanks = cells[(nextMask << 4) | from];
        while (blanks) {
          cost[nextKey | (31 - Math.clz32(blanks & -blanks))] = nextCost;
          blanks &= blanks - 1;
        }
      }
    }
  }
  return cost;
}

// A A A B       C is A reflected top to bottom. The second partition
// A A B B       transposes both positions and tile goals. A slide changes
// C C B B       only one group cost per partition. For the other groups,
// C C C .       only the blank moves, staying inside its free region.
const groups = [[0, 1, 2, 4, 5], [3, 6, 7, 10, 11], [12, 13, 14, 8, 9]];
const group = new Uint8Array(16);
const shift = new Uint8Array(16);
const flip = [0, 0, 12, 0, 0, 12];
const keys = new Int32Array(6);
const costs = new Uint8Array(6);
let patterns;

function preparePatterns(blank) {
  const regions = buildRegions();
  const a = buildPattern(groups[0], regions);
  const b = buildPattern(groups[1], regions);
  patterns = [a, b, a, a, b, a];
  for (let g = 0; g < 3; g++) {
    for (let i = 0; i < 5; i++) {
      const goal = groups[g][i];
      const tile = goal + 1;
      const offset = 4 * i + 4;
      group[tile] = g;
      shift[tile] = offset;
      keys[g] |= (board.indexOf(tile) ^ flip[g]) << offset;
      keys[g + 3] |= (transpose[board.indexOf(transpose[goal] + 1)] ^ flip[g]) << offset;
    }
    costs[g] = patterns[g][keys[g] | (blank ^ flip[g])];
    costs[g + 3] = patterns[g + 3][keys[g + 3] | (transpose[blank] ^ flip[g])];
  }
}

const lines = new Uint8Array(9); // index 8 is a zero-cost sentinel
const layers = [];

// IDA* with a remaining move budget. Reuse child records across nodes at
// the same depth. Only children within the current threshold enter the list.
function search(blank, previous, left, linear, first, second) {
  if (linear === 0) return true;
  const moves = layers[left];
  const adjacent = neighbors[blank];
  let n = 0;
  for (let i = 0; i < adjacent.length; i++) {
    const from = adjacent[i];
    if (from === previous) continue;
    const tile = board[from];
    const diff = blank ^ from;
    const move = moves[n];
    let h1 = 0, h2 = 0;
    if (patterns) {
      const g = group[tile];
      const k = keys[g] ^ (diff << shift[tile]);
      const c = patterns[g][k | (from ^ flip[g])];
      h1 = first + c - costs[g];
      if (h1 >= left) continue;

      const mirrorTile = transpose[tile - 1] + 1;
      const j = group[mirrorTile] + 3;
      const kt = keys[j] ^ (transpose[diff] << shift[mirrorTile]);
      const ct = patterns[j][kt | (transpose[from] ^ flip[j])];
      h2 = second + ct - costs[j];
      if (h2 >= left) continue;

      move.g = g;
      move.j = j;
      move.k = k;
      move.kt = kt;
      move.c = c;
      move.ct = ct;
    }

    // Sliding within a line preserves order. Only entering or leaving the
    // tile's goal row (vertical slide) or column (horizontal) can matter.
    const goal = tile - 1;
    let line = 8, penalty = 0;
    if (diff < 4) {
      const col = goal & 3;
      if (col === (from & 3) || col === (blank & 3)) line = col + 4;
    } else {
      const row = goal >> 2;
      if (row === (from >> 2) || row === (blank >> 2)) line = row;
    }
    if (line !== 8) {
      board[blank] = tile;
      board[from] = 0;
      penalty = lineCost(line);
      board[from] = tile;
      board[blank] = 0;
    }
    const h = linear + distance[tile * 16 + blank] - distance[tile * 16 + from]
      + penalty - lines[line];
    if (h >= left) continue;
    move.from = from;
    move.line = line;
    move.penalty = penalty;
    move.h = h;
    move.h1 = h1;
    move.h2 = h2;

    // Sort up to four children by maximum lower bound, then sum of bounds.
    move.score = 256 * Math.max(h, h1, h2) + h + h1 + h2;
    let at = n++;
    while (at && moves[at - 1].score > move.score) {
      moves[at] = moves[at - 1];
      at--;
    }
    moves[at] = move;
  }

  for (let i = 0; i < n; i++) {
    const m = moves[i];
    const g = m.g, j = m.j;
    const oldKey = keys[g], oldKeyT = keys[j];
    const oldCost = costs[g], oldCostT = costs[j];
    const oldPenalty = lines[m.line];
    keys[g] = m.k;
    keys[j] = m.kt;
    costs[g] = m.c;
    costs[j] = m.ct;
    lines[m.line] = m.penalty;
    board[blank] = board[m.from];
    board[m.from] = 0;
    if (search(m.from, blank, left - 1, m.h, m.h1, m.h2)) return true;
    board[m.from] = board[blank];
    board[blank] = 0;
    lines[m.line] = oldPenalty;
    keys[g] = oldKey;
    keys[j] = oldKeyT;
    costs[g] = oldCost;
    costs[j] = oldCostT;
  }
  return false;
}

function solve() {
  const blank = board.indexOf(0);
  let linear = 0;
  for (let p = 0; p < 16; p++) linear += distance[board[p] * 16 + p];
  for (let i = 0; i < 8; i++) {
    lines[i] = lineCost(i);
    linear += lines[i];
  }
  // Each slide flips Manhattan parity. Every solution has the same parity
  // as the initial bound. Each pattern sum also has this parity since it
  // counts one charged step per tile slide in a disjoint partition.
  let first = 0, second = 0;
  for (let limit = linear; ; limit += 2) {
    if (limit > 26 && !patterns) {
      preparePatterns(blank);
      first = costs[0] + costs[1] + costs[2];
      second = costs[3] + costs[4] + costs[5];
      limit = Math.max(limit, first, second);
    }
    while (layers.length <= limit) {
      layers.push(Array.from({ length: 4 }, () => ({
        g: 0, j: 3, k: 0, kt: 0, c: 0, ct: 0,
        from: 0, line: 8, penalty: 0, h: 0, h1: 0, h2: 0, score: 0
      })));
    }
    if (search(blank, -1, limit, linear, first, second)) return limit;
  }
}

process.stdout.write(solve() + '\n');
