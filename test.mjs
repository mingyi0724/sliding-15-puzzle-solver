import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const solver = fileURLToPath(new URL('./main.ts', import.meta.url));
const goal = '123456789abcdef0';
const asTiles = key => Array.from(key, ch => parseInt(ch, 16));

function format(tiles) {
  return [0, 4, 8, 12].map(i => tiles.slice(i, i + 4).join(' ')).join('\n') + '\n';
}

// Use file descriptors for redirection so the CLI also runs in sandboxes
// where Node's child-process socket pairs cannot deliver EOF.
const dir = mkdtempSync(join(tmpdir(), 'puzzle-test-'));
function run(input) {
  const inputFile = join(dir, 'input.txt'), outputFile = join(dir, 'output.txt');
  writeFileSync(inputFile, input);
  const stdin = openSync(inputFile, 'r'), stdout = openSync(outputFile, 'w');
  let elapsed;
  try {
    const start = performance.now();
    execFileSync(process.execPath, [solver], { stdio: [stdin, stdout, 'inherit'] });
    elapsed = performance.now() - start;
  } finally {
    closeSync(stdin);
    closeSync(stdout);
  }
  return { output: readFileSync(outputFile, 'utf8'), elapsed };
}

// Independent oracle for medium cases. Alternate complete breadth-first
// layers, so the first overlap gives the shortest possible combined path.
function bidirectionalBFS(start) {
  if (start === goal) return 0;
  let front = [start], back = [goal];
  let seen = new Map([[start, 0]]), other = new Map([[goal, 0]]);
  while (front.length) {
    const next = [];
    for (const key of front) {
      const d = seen.get(key) + 1;
      const blank = key.indexOf('0');
      for (const delta of [-4, -1, 1, 4]) {
        const p = blank + delta;
        if (p < 0 || p >= 16) continue;
        if (Math.abs(delta) === 1 && (p >> 2) !== (blank >> 2)) continue;
        const a = Math.min(p, blank), b = Math.max(p, blank);
        const child = key.slice(0, a) + key[b] + key.slice(a + 1, b) + key[a] + key.slice(b + 1);
        if (seen.has(child)) continue;
        if (other.has(child)) return d + other.get(child);
        seen.set(child, d);
        next.push(child);
      }
    }
    [front, back] = [back, next];
    [seen, other] = [other, seen];
  }
  throw new Error('Unreachable test board');
}

// Reproducible xorshift32 walk. Exclude the immediate inverse slide.
function scramble(seed, steps) {
  const tiles = asTiles(goal);
  let blank = 15, previous = -1;
  for (let i = 0; i < steps; i++) {
    const choices = [blank - 4, blank + 4, blank - 1, blank + 1].filter(p =>
      p >= 0 && p < 16 && p !== previous && Math.abs((p % 4) - (blank % 4)) <= 1);
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const from = choices[(seed >>> 0) % choices.length];
    tiles[blank] = tiles[from];
    tiles[from] = 0;
    previous = blank;
    blank = from;
  }
  return tiles;
}

function tests() {
  let passed = 0, failed = 0;
  function check(name, input, expected) {
    try {
      const { output } = run(input);
      assert.equal(output, expected + '\n');
      console.log('PASS ' + name + ' (' + expected + ')');
      passed++;
    } catch (err) {
      console.error('FAIL ' + name + ': ' + err.message);
      failed++;
    }
  }

  check('sample', '2 3 7 4\n1 5 0 8\n9 6 10 12\n13 14 11 15\n', 9);
  check('solved', format(asTiles(goal)), 0);
  check('one slide', format(asTiles('123456789abcde0f')), 1);
  check('two slides with extra whitespace', '\n 1 2 3 4\n\n5 6\t7 8\r\n9 10 0 12\n13 14 11   15 \n', 2);
  check('half turn of the lower right square', format(asTiles('123456789a0fdecb')), 6);
  for (const seed of [15, 531]) {
    const tiles = scramble(seed, 30);
    const key = tiles.map(t => t.toString(16)).join('');
    const optimum = bidirectionalBFS(key);
    check('30-slide walk, seed ' + seed + ', independent BFS', format(tiles), optimum);
  }
  // First board of Korf's 100-instance benchmark, rotated 180 degrees with
  // each nonzero tile t relabeled 16 - t to put the goal blank last.
  check('Korf instance 1', format([13, 6, 8, 12, 15, 14, 0, 10, 11, 7, 4, 5, 9, 1, 3, 2]), 57);

  console.log(passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}

function benchmark() {
  const input = format(scramble(15, 300));
  console.log('Random walk from goal, 300 slides, seed 15');
  process.stdout.write(input);
  const { output, elapsed } = run(input);
  assert.match(output, /^\d+\n$/);
  console.log('Answer: ' + output.trim());
  console.log('Elapsed: ' + elapsed.toFixed(1) + ' ms (including Node startup)');
}

try {
  if (process.argv.includes('--benchmark')) benchmark();
  else tests();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
