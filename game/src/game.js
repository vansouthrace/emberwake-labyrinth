// game.js — Emberwake Labyrinth state and rules: smooth keyboard + mouse
// movement, a timed and counted run, keys and gates, gems, traps, wisps,
// fog-of-war exploration, scoring, levels, pause, and screenshot states.

import { DIRS, generateVault, findPath, blockedCells, DIFFICULTIES } from './maze-gen.js';
import { drawBoard, drawMinimap, drawCompass } from './render.js';
import { sfx, startDrone, setMuted, isMuted } from './sound.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const bctx = board.getContext('2d');
const minimap = $('minimap');
const mctx = minimap.getContext('2d');
const compass = $('compass');
const cctx = compass.getContext('2d');

const params = new URLSearchParams(location.search);
const STEP_MS = 118;

const state = {
  mode: 'title', // title | playing | paused | won
  level: Math.max(1, parseInt(params.get('level') || '1', 10) || 1),
  diff: DIFFICULTIES[params.get('diff')] ? params.get('diff') : 'standard',
  baseSeed: params.get('seed') || 'emberwake',
  vault: null,
  explored: new Set(),
  player: { x: 0, y: 0, px: 0, py: 0, facing: { x: 1, y: 0 }, moving: false },
  moveAnim: null,
  queuedPath: [],
  heldKeys: [],
  keysHeld: 0,
  gemsGot: 0,
  moves: 0,
  elapsedMs: 0,
  penaltyMs: 0,
  started: false,
  score: 0,
  particles: [],
  floaters: [],
  hoverCell: null,
  previewPath: null,
  shake: 0,
  geometry: null,
  best: {}, // level -> {seconds, moves, score}
  totalScore: 0,
  toastTimer: 0,
  wispCooldownUntil: 0,
};

function fmtTime(ms) {
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
function fmtTimeShort(ms) {
  const total = Math.round(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
const cellKey = (x, y) => x + ',' + y;

function toast(html) {
  const el = $('toast');
  el.innerHTML = html;
  el.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function burst(x, y, colour, count = 16, spread = 0.5) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.25 + Math.random() * 0.75) * spread;
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.25,
      r: 0.03 + Math.random() * 0.05, life: 1, decay: 0.9 + Math.random() * 0.9, colour,
    });
  }
}
function floater(x, y, text, colour) {
  state.floaters.push({ x, y, text, colour, life: 1.15 });
}

function revealAround(x, y) {
  const R = 2.35;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (Math.hypot(dx, dy) > R) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= state.vault.cols || ny >= state.vault.rows) continue;
      state.explored.add(cellKey(nx, ny));
    }
  }
}

function liveScore() {
  if (!state.started) return 0;
  const v = state.vault;
  const seconds = (state.elapsedMs + state.penaltyMs) / 1000;
  const gemScore = state.gemsGot * 250;
  const paceBonus = Math.max(0, Math.round((v.parSeconds * 2.2 - seconds) * 6));
  const leanBonus = Math.max(0, (v.parMoves * 2 - state.moves) * 4);
  return Math.round((gemScore + paceBonus + leanBonus) * v.diff.scoreMul);
}

function questText() {
  const v = state.vault;
  const gatesLeft = v.gates.filter((g) => !g.open).length;
  const keysLeft = v.keys.filter((k) => !k.taken).length;
  if (state.mode === 'won') return 'The <b>Tide Door</b> stands open behind you.';
  if (gatesLeft > 0 && state.keysHeld === 0) {
    return `A barred gate blocks the way. Find a <b>brass key</b> (${keysLeft} hidden in side passages), then reach the <b>Tide Door</b>.`;
  }
  if (gatesLeft > 0) return `Key in hand. Open the <b>barred gate</b>, then make for the <b>Tide Door</b>.`;
  return 'The way is open. Reach the <b>Tide Door</b> — gems in dead ends are still worth score.';
}

function syncHud() {
  const v = state.vault;
  $('hudLevel').textContent = String(state.level);
  $('hudTime').textContent = fmtTime(state.elapsedMs + state.penaltyMs);
  $('hudMoves').textContent = String(state.moves);
  $('hudGems').innerHTML = `${state.gemsGot}<small>/${v.gems.length}</small>`;
  $('hudKeys').textContent = String(state.keysHeld);
  if (state.mode !== 'won') state.score = liveScore();
  $('hudScore').textContent = state.score.toLocaleString('en-US');
  const pct = Math.round((state.explored.size / (v.cols * v.rows)) * 100);
  $('mapPct').textContent = `${pct}% inked`;
  $('questTitle').textContent = `Vault ${state.level} — ${v.name}`;
  $('quest').innerHTML = questText();
  // Compass distance counts halls along corridors, ignoring barred gates:
  // the needle knows where the door is even when a gate bars the way.
  const path = findPath(v, state.player, v.exit, null);
  $('compassDist').textContent = path ? String(path.length - 1) : '—';
  const cleared = Object.keys(state.best).length;
  $('footBest').textContent = cleared
    ? `${cleared} vault${cleared > 1 ? 's' : ''} cleared this session · total score ${state.totalScore.toLocaleString('en-US')}`
    : 'No vault cleared yet this session.';
}

function newVault(level, { keepMode = false } = {}) {
  state.level = level;
  state.vault = generateVault(level, state.diff, state.baseSeed);
  const v = state.vault;
  state.explored = new Set();
  state.player = { x: v.start.x, y: v.start.y, px: v.start.x, py: v.start.y, facing: { x: 1, y: 0 }, moving: false };
  state.moveAnim = null;
  state.queuedPath = [];
  state.keysHeld = 0;
  state.gemsGot = 0;
  state.moves = 0;
  state.elapsedMs = 0;
  state.penaltyMs = 0;
  state.started = false;
  state.particles = [];
  state.floaters = [];
  state.previewPath = null;
  state.hoverCell = null;
  revealAround(v.start.x, v.start.y);
  if (!keepMode) state.mode = 'playing';
  $('titleOverlay').hidden = state.mode !== 'title';
  $('winOverlay').hidden = true;
  $('pauseOverlay').hidden = true;
  syncHud();
}

function startRun() {
  sfx.unlock();
  startDrone();
  if (state.mode === 'title') {
    state.mode = 'playing';
    $('titleOverlay').hidden = true;
    toast(`Vault ${state.level} — <b>${state.vault.name}</b>. Find the Tide Door.`);
  }
  syncHud();
}

function pauseRun(on) {
  if (on && state.mode === 'playing') {
    state.mode = 'paused';
    $('pauseOverlay').hidden = false;
  } else if (!on && state.mode === 'paused') {
    state.mode = 'playing';
    $('pauseOverlay').hidden = true;
  }
}

function winRun() {
  state.mode = 'won';
  state.queuedPath = [];
  sfx.win();
  const v = state.vault;
  burst(v.exit.x, v.exit.y, '#ffcf6b', 42, 0.9);
  burst(v.exit.x, v.exit.y, '#39d0c4', 26, 0.7);
  const totalMs = state.elapsedMs + state.penaltyMs;
  const seconds = totalMs / 1000;
  let stars = 1;
  if (seconds <= v.parSeconds * 1.7 && state.moves <= v.parMoves * 1.9) stars = 2;
  if (seconds <= v.parSeconds * 1.15 && state.moves <= v.parMoves * 1.35) stars = 3;
  if (state.gemsGot === v.gems.length && stars < 3) stars++;
  state.score = liveScore() + 1000 + stars * 250;
  const prevBest = state.best[state.level];
  if (!prevBest || state.score > prevBest.score) {
    state.best[state.level] = { seconds, moves: state.moves, score: state.score };
  }
  state.totalScore += state.score;
  $('winEyebrow').textContent = `Vault ${state.level} cleared — ${v.name}`;
  $('winTitle').textContent = stars === 3 ? 'A flawless escape' : 'The Tide Door opens';
  $('winStars').innerHTML = [1, 2, 3].map((i) => i <= stars ? '★' : '<span class="off">★</span>').join('');
  $('winLine').innerHTML = state.gemsGot === v.gems.length
    ? 'Every tide-gem pocketed, and out before the water. The vault keeps nothing of yours.'
    : `Out with <b>${state.gemsGot} of ${v.gems.length}</b> tide-gems. Par was ${fmtTimeShort(v.parSeconds * 1000)} in ${v.parMoves} moves.`;
  $('winTime').textContent = fmtTimeShort(totalMs);
  $('winMoves').textContent = String(state.moves);
  $('winGems').textContent = `${state.gemsGot}/${v.gems.length}`;
  $('winScore').textContent = state.score.toLocaleString('en-US');
  $('winBest').textContent = `Best on this vault: ${state.best[state.level].score.toLocaleString('en-US')} points · session total ${state.totalScore.toLocaleString('en-US')}`;
  $('nextBtn').textContent = `Next vault — ${generateVault(state.level + 1, state.diff, state.baseSeed).name}`;
  setTimeout(() => { if (state.mode === 'won') $('winOverlay').hidden = false; }, 650);
  syncHud();
}

function onEnterCell(x, y) {
  const v = state.vault;
  revealAround(x, y);
  const gem = v.gems.find((g) => !g.taken && g.x === x && g.y === y);
  if (gem) {
    gem.taken = true;
    state.gemsGot++;
    sfx.gem();
    burst(x, y, '#39d0c4', 18, 0.55);
    floater(x, y, '+250 gem', '#7df0e4');
    if (state.gemsGot === v.gems.length) toast('Every <b>tide-gem</b> in the vault is yours.');
  }
  const keyItem = v.keys.find((k) => !k.taken && k.x === x && k.y === y);
  if (keyItem) {
    keyItem.taken = true;
    state.keysHeld++;
    sfx.key();
    burst(x, y, '#ffcf6b', 20, 0.55);
    floater(x, y, 'Brass key!', '#ffcf6b');
    toast('You found a <b>brass key</b>. A barred gate will open for you now.');
  }
  const trap = v.traps.find((t) => t.x === x && t.y === y);
  if (trap) {
    state.penaltyMs += 5000;
    state.shake = 1;
    sfx.trap();
    burst(x, y, '#cddce2', 14, 0.5);
    floater(x, y, '+5s spikes!', '#ffb0a0');
  }
  if (x === v.exit.x && y === v.exit.y) winRun();
  syncHud();
}

function tryStep(dir) {
  if (state.mode !== 'playing' || state.moveAnim) return false;
  const v = state.vault;
  const { x, y } = state.player;
  state.player.facing = { x: dir.dx, y: dir.dy };
  const walls = v.walls[y * v.cols + x];
  if (walls & dir.bit) {
    sfx.bump();
    state.shake = Math.max(state.shake, 0.35);
    return false;
  }
  const nx = x + dir.dx, ny = y + dir.dy;
  const gate = v.gates.find((g) => !g.open && g.x === nx && g.y === ny);
  if (gate) {
    if (state.keysHeld <= 0) {
      sfx.locked();
      state.shake = Math.max(state.shake, 0.5);
      toast('Barred shut. It needs a <b>brass key</b> from a side passage.');
      return false;
    }
    state.keysHeld--;
    gate.open = true;
    sfx.gate();
    burst(nx, ny, '#ffb84d', 24, 0.65);
    floater(nx, ny, 'Gate open!', '#ffcf6b');
  }
  if (!state.started) { state.started = true; }
  state.moves++;
  state.moveAnim = { fromX: x, fromY: y, toX: nx, toY: ny, t: 0 };
  state.player.moving = true;
  sfx.step();
  syncHud();
  return true;
}

function stepToward(cell) {
  const dx = Math.sign(cell.x - state.player.x);
  const dy = Math.sign(cell.y - state.player.y);
  const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
  return dir ? tryStep(dir) : false;
}

function updateMovement(dt) {
  if (state.moveAnim) {
    const anim = state.moveAnim;
    anim.t += dt / STEP_MS;
    const t = Math.min(1, anim.t);
    const ease = t * t * (3 - 2 * t);
    state.player.px = anim.fromX + (anim.toX - anim.fromX) * ease;
    state.player.py = anim.fromY + (anim.toY - anim.fromY) * ease;
    if (t >= 1) {
      state.player.x = anim.toX;
      state.player.y = anim.toY;
      state.player.px = anim.toX;
      state.player.py = anim.toY;
      state.moveAnim = null;
      state.player.moving = false;
      onEnterCell(anim.toX, anim.toY);
    }
    return;
  }
  if (state.mode !== 'playing') return;
  if (state.queuedPath.length) {
    const next = state.queuedPath[0];
    if (next.x === state.player.x && next.y === state.player.y) { state.queuedPath.shift(); return; }
    if (stepToward(next)) state.queuedPath.shift();
    else state.queuedPath = [];
    return;
  }
  const held = state.heldKeys[state.heldKeys.length - 1];
  if (held) tryStep(held);
}

function updateWisps(dt, now) {
  const v = state.vault;
  for (const wisp of v.wisps) {
    wisp.timer = (wisp.timer || 0) + dt;
    if (state.mode === 'playing' && wisp.timer >= wisp.stepMs) {
      wisp.timer = 0;
      wisp.at += wisp.dir;
      if (wisp.at >= wisp.route.length - 1) { wisp.at = wisp.route.length - 1; wisp.dir = -1; }
      if (wisp.at <= 0) { wisp.at = 0; wisp.dir = 1; }
      wisp.x = wisp.route[wisp.at].x;
      wisp.y = wisp.route[wisp.at].y;
    }
    const k = Math.min(1, dt / 180);
    wisp.px += (wisp.x - wisp.px) * k;
    wisp.py += (wisp.y - wisp.py) * k;
    if (state.mode === 'playing' && now > state.wispCooldownUntil &&
        wisp.x === state.player.x && wisp.y === state.player.y) {
      state.wispCooldownUntil = now + 2500;
      state.penaltyMs += 10000;
      state.shake = 1;
      sfx.wisp();
      burst(state.player.x, state.player.y, '#9fd8ff', 26, 0.7);
      floater(state.player.x, state.player.y, '+10s wisp!', '#bfe4ff');
      toast('A <b>wisp</b> brushes past and steals ten seconds of lantern-light.');
      // Knocked back along the corridor you came from, if there is one.
      const back = DIRS.find((d) => d.dx === -state.player.facing.x && d.dy === -state.player.facing.y);
      state.queuedPath = [];
      if (back) setTimeout(() => { if (state.mode === 'playing') tryStep(back); }, 60);
      syncHud();
    }
  }
}

function updateFx(dt) {
  const s = dt / 1000;
  for (const p of state.particles) {
    p.x += p.vx * s; p.y += p.vy * s; p.vy += 0.55 * s;
    p.life -= p.decay * s;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) f.life -= s * 0.85;
  state.floaters = state.floaters.filter((f) => f.life > 0);
  state.shake = Math.max(0, state.shake - s * 2.6);
}

let lastNow = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastNow);
  lastNow = now;
  if (state.mode === 'playing' && state.started) {
    state.elapsedMs += dt;
    $('hudTime').textContent = fmtTime(state.elapsedMs + state.penaltyMs);
    if ((state.moves + Math.floor(state.elapsedMs / 500)) % 2 === 0) {
      $('hudScore').textContent = liveScore().toLocaleString('en-US');
    }
  }
  updateMovement(dt);
  updateWisps(dt, now);
  updateFx(dt);
  drawBoard(bctx, board.width, board.height, state, now);
  drawMinimap(mctx, minimap.width, state, now);
  const angle = Math.atan2(
    state.vault.exit.x - state.player.px,
    -(state.vault.exit.y - state.player.py),
  );
  drawCompass(cctx, compass.width, angle, now);
  requestAnimationFrame(frame);
}

// --- input: keyboard -------------------------------------------------------
const KEY_DIRS = {
  ArrowUp: DIRS[0], KeyW: DIRS[0],
  ArrowRight: DIRS[1], KeyD: DIRS[1],
  ArrowDown: DIRS[2], KeyS: DIRS[2],
  ArrowLeft: DIRS[3], KeyA: DIRS[3],
};
window.addEventListener('keydown', (event) => {
  if (event.repeat && !KEY_DIRS[event.code]) return;
  const dir = KEY_DIRS[event.code];
  if (dir) {
    event.preventDefault();
    if (state.mode === 'title') startRun();
    if (!state.heldKeys.includes(dir)) state.heldKeys.push(dir);
    state.queuedPath = [];
    if (!state.moveAnim) tryStep(dir);
    return;
  }
  if (event.code === 'KeyP' || event.code === 'Escape') {
    if (state.mode === 'playing') pauseRun(true);
    else if (state.mode === 'paused') pauseRun(false);
  } else if (event.code === 'KeyR') {
    if (state.mode !== 'title') { newVault(state.level); toast('Vault reset. The lantern is relit.'); }
  } else if (event.code === 'KeyM') {
    toggleSound();
  } else if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    if (state.mode === 'title') startRun();
    else if (state.mode === 'won') newVault(state.level + 1);
    else if (state.mode === 'paused') pauseRun(false);
  }
});
window.addEventListener('keyup', (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) state.heldKeys = state.heldKeys.filter((d) => d !== dir);
});

// --- input: mouse ----------------------------------------------------------
function cellFromEvent(event) {
  const rect = board.getBoundingClientRect();
  const sx = board.width / rect.width, sy = board.height / rect.height;
  const mx = (event.clientX - rect.left) * sx;
  const my = (event.clientY - rect.top) * sy;
  const g = state.geometry;
  if (!g) return null;
  const x = Math.floor((mx - g.ox) / g.cell);
  const y = Math.floor((my - g.oy) / g.cell);
  if (x < 0 || y < 0 || x >= state.vault.cols || y >= state.vault.rows) return null;
  return { x, y };
}
board.addEventListener('mousemove', (event) => {
  if (state.mode !== 'playing') { state.hoverCell = null; state.previewPath = null; return; }
  const cell = cellFromEvent(event);
  state.hoverCell = cell;
  state.previewPath = cell
    ? findPath(state.vault, state.player, cell, blockedCells(state.vault, state.keysHeld))
    : null;
});
board.addEventListener('mouseleave', () => { state.hoverCell = null; state.previewPath = null; });
board.addEventListener('click', (event) => {
  sfx.unlock();
  if (state.mode === 'title') { startRun(); return; }
  if (state.mode !== 'playing') return;
  const cell = cellFromEvent(event);
  if (!cell) return;
  const path = findPath(state.vault, state.player, cell, blockedCells(state.vault, state.keysHeld));
  if (!path || path.length < 2) {
    if (cell.x === state.vault.exit.x && cell.y === state.vault.exit.y) {
      toast('The <b>Tide Door</b> is beyond a barred gate. A brass key first.');
    } else {
      toast('No corridor leads there — a gate or wall is in the way.');
    }
    sfx.locked();
    return;
  }
  state.heldKeys = [];
  state.queuedPath = path.slice(1);
  sfx.click();
});

// --- buttons ---------------------------------------------------------------
function toggleSound() {
  const nowMuted = setMuted(!isMuted());
  $('soundBtn').textContent = nowMuted ? 'Sound off' : 'Sound on';
  if (!nowMuted) { sfx.unlock(); startDrone(); sfx.click(); }
}
$('startBtn').addEventListener('click', startRun);
$('howBtn').addEventListener('click', () => {
  sfx.unlock(); sfx.click();
  toast('Walk with <b>WASD / arrows</b> or <b>click</b> a corridor. Keys open gates; the map inks in as you go.');
});
$('nextBtn').addEventListener('click', () => { sfx.click(); newVault(state.level + 1); });
$('replayBtn').addEventListener('click', () => { sfx.click(); newVault(state.level); });
$('resumeBtn').addEventListener('click', () => pauseRun(false));
$('pauseRestartBtn').addEventListener('click', () => newVault(state.level));
$('restartBtn').addEventListener('click', () => { if (state.mode !== 'title') newVault(state.level); });
$('pauseBtn').addEventListener('click', () => {
  if (state.mode === 'playing') pauseRun(true);
  else if (state.mode === 'paused') pauseRun(false);
});
$('soundBtn').addEventListener('click', toggleSound);
document.querySelectorAll('#diffRow button').forEach((btn) => {
  btn.classList.toggle('on', btn.dataset.diff === state.diff);
  btn.addEventListener('click', () => {
    state.diff = btn.dataset.diff;
    document.querySelectorAll('#diffRow button').forEach((b) => b.classList.toggle('on', b === btn));
    sfx.unlock(); sfx.click();
    newVault(state.level, { keepMode: state.mode === 'title' });
    if (state.mode === 'title') $('titleOverlay').hidden = false;
    toast(`Difficulty: <b>${DIFFICULTIES[state.diff].label}</b>. The vault reshapes itself.`);
  });
});

// --- screenshot states: real game states, staged deterministically ---------
function stageShot(kind) {
  const v = state.vault;
  const walkSolution = (fraction) => {
    const steps = Math.floor(v.solution.length * fraction);
    for (let i = 0; i <= steps && i < v.solution.length; i++) {
      revealAround(v.solution[i].x, v.solution[i].y);
    }
    const at = v.solution[Math.min(steps, v.solution.length - 1)];
    state.player.x = at.x; state.player.y = at.y;
    state.player.px = at.x; state.player.py = at.y;
    const next = v.solution[Math.min(steps + 1, v.solution.length - 1)];
    state.player.facing = { x: Math.sign(next.x - at.x) || 1, y: Math.sign(next.y - at.y) };
    state.moves = steps + 6;
    state.started = true;
    return at;
  };
  if (kind === 'title') {
    walkSolution(0.34);
    state.moves = 0;
    state.elapsedMs = 0;
    state.started = false;
    state.mode = 'title';
    $('titleOverlay').hidden = false;
  } else if (kind === 'play') {
    state.mode = 'playing';
    $('titleOverlay').hidden = true;
    walkSolution(0.46);
    // Show a run in progress: a gem pocketed, a key carried, map half inked.
    const gem = v.gems[0];
    if (gem) { gem.taken = true; state.gemsGot = 1; revealAround(gem.x, gem.y); }
    const keyItem = v.keys[0];
    if (keyItem) { keyItem.taken = true; state.keysHeld = 1; revealAround(keyItem.x, keyItem.y); }
    state.elapsedMs = 47000;
    state.previewPath = findPath(v, state.player, v.exit, blockedCells(v, state.keysHeld));
    if (state.previewPath) state.previewPath = state.previewPath.slice(0, 9);
    const hover = state.previewPath && state.previewPath[state.previewPath.length - 1];
    if (hover) state.hoverCell = hover;
  } else if (kind === 'deep') {
    state.mode = 'playing';
    $('titleOverlay').hidden = true;
    walkSolution(0.58);
    v.gems.slice(0, 3).forEach((gem) => { gem.taken = true; revealAround(gem.x, gem.y); });
    state.gemsGot = Math.min(3, v.gems.length);
    if (v.gates[0]) v.gates[0].open = true;
    if (v.keys[0]) { v.keys[0].taken = true; revealAround(v.keys[0].x, v.keys[0].y); }
    state.keysHeld = 1;
    if (v.keys[1]) revealAround(v.keys[1].x, v.keys[1].y);
    revealAround(v.exit.x, v.exit.y);
    state.elapsedMs = 96400;
    state.penaltyMs = 5000;
  } else if (kind === 'win') {
    state.mode = 'playing';
    $('titleOverlay').hidden = true;
    for (const cell of v.solution) revealAround(cell.x, cell.y);
    v.gems.forEach((gem, i) => { if (i < v.gems.length - 1) gem.taken = true; revealAround(gem.x, gem.y); });
    state.gemsGot = Math.max(0, v.gems.length - 1);
    v.gates.forEach((g) => { g.open = true; });
    v.keys.forEach((k) => { k.taken = true; });
    state.player.x = v.exit.x; state.player.y = v.exit.y;
    state.player.px = v.exit.x; state.player.py = v.exit.y;
    state.moves = v.parMoves + 9;
    state.elapsedMs = v.parSeconds * 1000 * 0.94;
    state.started = true;
    winRun();
    $('winOverlay').hidden = false;
  }
  syncHud();
}

// --- boot ------------------------------------------------------------------
newVault(state.level, { keepMode: true });
state.mode = 'title';
$('titleOverlay').hidden = false;
const shot = params.get('shot');
if (shot === 'deep' && !params.get('level')) {
  newVault(4, { keepMode: true });
}
if (shot) stageShot(shot);
syncHud();
requestAnimationFrame(frame);
