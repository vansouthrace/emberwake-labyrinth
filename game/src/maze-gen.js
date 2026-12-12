// maze-gen.js — builds one vault: a seeded labyrinth with a far Tide Door,
// barred gates that force key detours, tide-gems in dead ends, spike grates,
// and wisp patrol routes. Also owns pathfinding for click-to-move.

import { makeRng } from './rng.js';

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, bit: 1, opp: 4 },
  { name: 'east', dx: 1, dy: 0, bit: 2, opp: 8 },
  { name: 'south', dx: 0, dy: 1, bit: 4, opp: 1 },
  { name: 'west', dx: -1, dy: 0, bit: 8, opp: 2 },
];

export const VAULT_NAMES = [
  'The Drowned Steps', 'Hall of Low Water', 'The Brass Antechamber',
  'Galleries of Silt', 'The Keeper\u2019s Shortcut', 'Vault of Nine Bells',
  'The Flooded Archive', 'Stairs That Breathe', 'The Long Dark Landing',
  'Chamber of the Last Tide',
];

export const DIFFICULTIES = {
  story:    { label: 'Story',    sizeBonus: -2, braid: 0.16, traps: 0.010, wisps: 0, wispMs: 0,    scoreMul: 1 },
  standard: { label: 'Standard', sizeBonus: 0,  braid: 0.09, traps: 0.022, wisps: 1, wispMs: 620,  scoreMul: 1.5 },
  brutal:   { label: 'Brutal',   sizeBonus: 3,  braid: 0.04, traps: 0.038, wisps: 2, wispMs: 470,  scoreMul: 2.2 },
};

export function levelConfig(level, diffKey) {
  const diff = DIFFICULTIES[diffKey] || DIFFICULTIES.standard;
  const cols = Math.min(27, 13 + level * 2 + diff.sizeBonus);
  const rows = Math.min(21, 10 + Math.round(level * 1.5) + Math.round(diff.sizeBonus * 0.7));
  return {
    level,
    diffKey,
    diff,
    cols: Math.max(11, cols),
    rows: Math.max(9, rows),
    gates: level >= 4 ? 3 : level >= 2 ? 2 : 1,
    gems: 5 + level,
    name: VAULT_NAMES[(level - 1) % VAULT_NAMES.length],
  };
}

const keyOf = (x, y) => x + ',' + y;

function carveMaze(cols, rows, rng) {
  const walls = new Uint8Array(cols * rows).fill(15);
  const seen = new Uint8Array(cols * rows);
  const stack = [[0, rows - 1]];
  seen[(rows - 1) * cols] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!seen[ny * cols + nx]) options.push(d);
    }
    if (!options.length) { stack.pop(); continue; }
    const d = rng.pick(options);
    const nx = x + d.dx, ny = y + d.dy;
    walls[y * cols + x] &= ~d.bit;
    walls[ny * cols + nx] &= ~d.opp;
    seen[ny * cols + nx] = 1;
    stack.push([nx, ny]);
  }
  return walls;
}

function braidLoops(walls, cols, rows, rng, amount) {
  // Knock out a few extra walls so a wrong turn can loop back instead of
  // always ending in a dead end. Fewer loops on Brutal: every choice bites.
  let tries = Math.floor(cols * rows * amount);
  while (tries-- > 0) {
    const x = rng.int(cols), y = rng.int(rows);
    const d = rng.pick(DIRS);
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    walls[y * cols + x] &= ~d.bit;
    walls[ny * cols + nx] &= ~d.opp;
  }
}

export function neighbours(vault, x, y, blocked) {
  const out = [];
  const w = vault.walls[y * vault.cols + x];
  for (const d of DIRS) {
    if (w & d.bit) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (blocked && blocked.has(keyOf(nx, ny))) continue;
    out.push({ x: nx, y: ny, dir: d });
  }
  return out;
}

export function findPath(vault, from, to, blocked) {
  if (from.x === to.x && from.y === to.y) return [{ x: from.x, y: from.y }];
  const prev = new Map([[keyOf(from.x, from.y), null]]);
  const queue = [{ x: from.x, y: from.y }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of neighbours(vault, cur.x, cur.y, blocked)) {
      const k = keyOf(n.x, n.y);
      if (prev.has(k)) continue;
      prev.set(k, cur);
      if (n.x === to.x && n.y === to.y) {
        const path = [{ x: n.x, y: n.y }];
        let p = cur;
        while (p) { path.push({ x: p.x, y: p.y }); p = prev.get(keyOf(p.x, p.y)); }
        return path.reverse();
      }
      queue.push({ x: n.x, y: n.y });
    }
  }
  return null;
}

function distancesFrom(vault, from, blocked) {
  const dist = new Map([[keyOf(from.x, from.y), 0]]);
  const queue = [{ x: from.x, y: from.y }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist.get(keyOf(cur.x, cur.y));
    for (const n of neighbours(vault, cur.x, cur.y, blocked)) {
      const k = keyOf(n.x, n.y);
      if (dist.has(k)) continue;
      dist.set(k, d0 + 1);
      queue.push({ x: n.x, y: n.y });
    }
  }
  return dist;
}

function degree(vault, x, y) {
  const w = vault.walls[y * vault.cols + x];
  return DIRS.filter((d) => !(w & d.bit)).length;
}

export function generateVault(level, diffKey, seed) {
  const cfg = levelConfig(level, diffKey);
  const rng = makeRng(`${seed}|${level}|${diffKey}`);
  const { cols, rows } = cfg;
  const walls = carveMaze(cols, rows, rng);
  braidLoops(walls, cols, rows, rng, cfg.diff.braid);

  const vault = {
    ...cfg, seed, walls,
    start: { x: 0, y: rows - 1 },
    exit: { x: cols - 1, y: 0 },
    gates: [], keys: [], gems: [], traps: [], wisps: [],
    solution: [], parMoves: 0, parSeconds: 0,
  };

  // The Tide Door sits in the hall farthest (by corridor) from the start.
  const dist = distancesFrom(vault, vault.start, null);
  let best = -1;
  for (const [k, d] of dist) {
    if (d > best) { best = d; const [x, y] = k.split(',').map(Number); vault.exit = { x, y }; }
  }
  vault.solution = findPath(vault, vault.start, vault.exit, null) || [];
  vault.parMoves = vault.solution.length - 1;
  vault.parSeconds = Math.max(20, Math.round(vault.parMoves * 0.62));

  const taken = new Set([keyOf(vault.start.x, vault.start.y), keyOf(vault.exit.x, vault.exit.y)]);
  const solSet = new Set(vault.solution.map((c) => keyOf(c.x, c.y)));

  // Gates stand on the true route; each key hides somewhere reachable before
  // its gate, preferably down a dead-end side passage, so the detour is real.
  const gateFractions = cfg.gates === 1 ? [0.55] : cfg.gates === 2 ? [0.38, 0.74] : [0.3, 0.55, 0.8];
  const gateCells = [];
  for (const f of gateFractions) {
    const idx = Math.min(vault.solution.length - 2, Math.max(2, Math.floor(vault.solution.length * f)));
    const cell = vault.solution[idx];
    if (cell && !taken.has(keyOf(cell.x, cell.y))) {
      gateCells.push({ x: cell.x, y: cell.y, id: gateCells.length, open: false });
      taken.add(keyOf(cell.x, cell.y));
    }
  }
  vault.gates = gateCells;

  const blockedSoFar = new Set();
  for (const gate of gateCells) {
    const blocked = new Set([...blockedSoFar, ...gateCells.slice(gate.id).map((g) => keyOf(g.x, g.y))]);
    const reach = distancesFrom(vault, vault.start, blocked);
    const candidates = [];
    for (const [k, d] of reach) {
      if (taken.has(k) || d < 4) continue;
      const [x, y] = k.split(',').map(Number);
      let score = d + rng.next() * 6;
      if (degree(vault, x, y) === 1) score += 14;        // dead end: a real detour
      if (!solSet.has(k)) score += 9;                    // off the true route
      candidates.push({ x, y, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    const spot = candidates[0] || { x: 1, y: rows - 1 };
    vault.keys.push({ x: spot.x, y: spot.y, id: gate.id, taken: false });
    taken.add(keyOf(spot.x, spot.y));
    blockedSoFar.add(keyOf(gate.x, gate.y));
  }

  // Gems reward exploring dead ends and far corners.
  const gemCandidates = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = keyOf(x, y);
    if (taken.has(k)) continue;
    let score = (dist.get(k) || 0) + rng.next() * 8;
    if (degree(vault, x, y) === 1) score += 12;
    if (!solSet.has(k)) score += 5;
    gemCandidates.push({ x, y, score });
  }
  gemCandidates.sort((a, b) => b.score - a.score);
  for (const c of gemCandidates.slice(0, cfg.gems)) {
    vault.gems.push({ x: c.x, y: c.y, taken: false });
    taken.add(keyOf(c.x, c.y));
  }

  // Spike grates: never on the start/exit/key/gem, rarely on the true route.
  const trapCount = Math.round(cols * rows * cfg.diff.traps);
  let guard = 0;
  while (vault.traps.length < trapCount && guard++ < 400) {
    const x = rng.int(cols), y = rng.int(rows);
    const k = keyOf(x, y);
    if (taken.has(k)) continue;
    if (solSet.has(k) && rng.chance(0.65)) continue;
    if ((dist.get(k) || 0) < 5) continue;
    vault.traps.push({ x, y });
    taken.add(k);
  }

  // Wisps patrol stretches of the true route, so the short way is watched.
  const wispCount = cfg.diff.wisps + (level >= 5 ? 1 : 0);
  for (let i = 0; i < wispCount; i++) {
    const lo = Math.floor(vault.solution.length * (0.25 + i * 0.3));
    const hi = Math.min(vault.solution.length - 2, lo + 9 + level);
    const route = vault.solution.slice(lo, Math.max(lo + 3, hi));
    if (route.length >= 3) {
      vault.wisps.push({ route, at: rng.int(route.length), dir: 1, x: route[0].x, y: route[0].y, px: route[0].x, py: route[0].y, stepMs: cfg.diff.wispMs });
    }
  }
  return vault;
}

export function blockedCells(vault, keysHeld) {
  // A gate blocks its hall until the keeper carries a key for it. Holding any
  // spare key means the next gate will open on touch, so pathfinding may pass.
  const blocked = new Set();
  let spare = keysHeld;
  for (const gate of vault.gates) {
    if (gate.open) continue;
    if (spare > 0) { spare--; continue; }
    blocked.add(keyOf(gate.x, gate.y));
  }
  return blocked;
}
