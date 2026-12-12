// render.js — all canvas painting: wet stone halls, raised walls, lantern
// light over fog, the golden Tide Door, keeper, wisps, particles, the
// parchment minimap that inks in as you explore, and the compass needle.

import { DIRS } from './maze-gen.js';

function tileHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function boardGeometry(width, height, vault) {
  const pad = 26;
  const cell = Math.min((width - pad * 2) / vault.cols, (height - pad * 2) / vault.rows);
  const w = cell * vault.cols, h = cell * vault.rows;
  return { cell, ox: (width - w) / 2, oy: (height - h) / 2, w, h };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFloor(ctx, g, vault, explored, now) {
  for (let y = 0; y < vault.rows; y++) {
    for (let x = 0; x < vault.cols; x++) {
      const px = g.ox + x * g.cell, py = g.oy + y * g.cell;
      const seen = explored.has(x + ',' + y);
      const v = tileHash(x, y);
      const checker = (x + y) % 2 === 0;
      ctx.fillStyle = seen
        ? (checker ? '#1d454e' : '#19404a')
        : (checker ? '#10262e' : '#0e222a');
      ctx.fillRect(px, py, g.cell + 0.5, g.cell + 0.5);
      if (seen) {
        ctx.fillStyle = `rgba(255,255,255,${0.025 + v * 0.03})`;
        ctx.fillRect(px + 2, py + 2, g.cell - 4, Math.max(2, g.cell * 0.16));
        if (v > 0.78) { // a still puddle catching the light
          const shimmer = 0.10 + 0.05 * Math.sin(now / 700 + x * 1.7 + y);
          ctx.fillStyle = `rgba(140,220,230,${shimmer})`;
          ctx.beginPath();
          ctx.ellipse(px + g.cell * (0.3 + v * 0.4), py + g.cell * 0.68, g.cell * 0.24, g.cell * 0.1, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (v < 0.14) { // cracked flagstone
          ctx.strokeStyle = 'rgba(0,0,0,0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px + g.cell * 0.2, py + g.cell * 0.8);
          ctx.lineTo(px + g.cell * 0.45, py + g.cell * 0.5);
          ctx.lineTo(px + g.cell * 0.72, py + g.cell * 0.62);
          ctx.stroke();
        }
      }
    }
  }
}

function wallSegment(ctx, x1, y1, x2, y2, thick, seen) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = thick + 3;
  ctx.beginPath(); ctx.moveTo(x1, y1 + 2.5); ctx.lineTo(x2, y2 + 2.5); ctx.stroke();
  const grad = ctx.createLinearGradient(x1, y1, x2, y2);
  if (seen) { grad.addColorStop(0, '#4d7d88'); grad.addColorStop(0.5, '#38626e'); grad.addColorStop(1, '#2b4f5b'); }
  else { grad.addColorStop(0, '#274b55'); grad.addColorStop(1, '#1b3942'); }
  ctx.strokeStyle = grad;
  ctx.lineWidth = thick;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = seen ? 'rgba(220,245,245,0.35)' : 'rgba(180,220,220,0.14)';
  ctx.lineWidth = Math.max(1.4, thick * 0.24);
  ctx.beginPath(); ctx.moveTo(x1, y1 - thick * 0.28); ctx.lineTo(x2, y2 - thick * 0.28); ctx.stroke();
}

function drawWalls(ctx, g, vault, explored) {
  const thick = Math.max(5, g.cell * 0.2);
  for (let y = 0; y < vault.rows; y++) {
    for (let x = 0; x < vault.cols; x++) {
      const w = vault.walls[y * vault.cols + x];
      const px = g.ox + x * g.cell, py = g.oy + y * g.cell;
      const seen = explored.has(x + ',' + y);
      if (w & 1) wallSegment(ctx, px, py, px + g.cell, py, thick, seen);
      if (w & 8) wallSegment(ctx, px, py, px, py + g.cell, thick, seen);
      if (y === vault.rows - 1 && (w & 4)) wallSegment(ctx, px, py + g.cell, px + g.cell, py + g.cell, thick, seen);
      if (x === vault.cols - 1 && (w & 2)) wallSegment(ctx, px + g.cell, py, px + g.cell, py + g.cell, thick, seen);
    }
  }
  // Corner studs where walls meet, like riveted vault stone.
  ctx.fillStyle = '#5d8b96';
  for (let y = 0; y <= vault.rows; y++) {
    for (let x = 0; x <= vault.cols; x++) {
      if (!explored.has(Math.min(x, vault.cols - 1) + ',' + Math.min(y, vault.rows - 1))) continue;
      ctx.beginPath();
      ctx.arc(g.ox + x * g.cell, g.oy + y * g.cell, Math.max(1.6, g.cell * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawExitDoor(ctx, cx, cy, cell, now, seen) {
  const pulse = 0.5 + 0.5 * Math.sin(now / 420);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cell * 1.5);
  glow.addColorStop(0, `rgba(255,207,107,${seen ? 0.5 + pulse * 0.2 : 0.22})`);
  glow.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, cell * 1.5, 0, Math.PI * 2); ctx.fill();
  const w = cell * 0.72, h = cell * 0.94;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#6e4517';
  roundRect(ctx, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6, 9); ctx.fill();
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, '#ffe9b0'); grad.addColorStop(0.55, '#ffb84d'); grad.addColorStop(1, '#e08a2e');
  ctx.fillStyle = grad;
  roundRect(ctx, -w / 2, -h / 2, w, h, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(110,69,23,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -h / 2 + 4); ctx.lineTo(0, h / 2 - 4); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -h * 0.12, w * 0.24, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff6de';
  ctx.beginPath(); ctx.arc(-w * 0.16, 0, 2.6, 0, Math.PI * 2); ctx.arc(w * 0.16, 0, 2.6, 0, Math.PI * 2); ctx.fill();
  // Rising spark motes so the door reads as the goal from across the vault.
  ctx.fillStyle = `rgba(255,230,170,${0.55 + pulse * 0.4})`;
  for (let i = 0; i < 5; i++) {
    const t = ((now / 1300) + i * 0.21) % 1;
    const sx = Math.sin(i * 2.4 + now / 600) * w * 0.42;
    ctx.beginPath(); ctx.arc(sx, h / 2 - t * h * 1.25, 1.8 - t, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawGem(ctx, cx, cy, cell, now, phase) {
  const bob = Math.sin(now / 380 + phase) * cell * 0.05;
  const r = cell * 0.21;
  const glow = ctx.createRadialGradient(cx, cy + bob, 1, cx, cy + bob, cell * 0.62);
  glow.addColorStop(0, 'rgba(57,208,196,0.5)');
  glow.addColorStop(1, 'rgba(57,208,196,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy + bob, cell * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(Math.sin(now / 900 + phase) * 0.18);
  ctx.fillStyle = '#39d0c4';
  ctx.beginPath();
  ctx.moveTo(0, -r); ctx.lineTo(r * 0.78, -r * 0.15); ctx.lineTo(0, r); ctx.lineTo(-r * 0.78, -r * 0.15);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(0, -r); ctx.lineTo(r * 0.4, -r * 0.15); ctx.lineTo(0, r * 0.34); ctx.lineTo(-r * 0.4, -r * 0.15);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawKey(ctx, cx, cy, cell, now) {
  const bob = Math.sin(now / 340) * cell * 0.05;
  const glow = ctx.createRadialGradient(cx, cy + bob, 1, cx, cy + bob, cell * 0.66);
  glow.addColorStop(0, 'rgba(255,184,77,0.55)');
  glow.addColorStop(1, 'rgba(255,184,77,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy + bob, cell * 0.66, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(-0.6 + Math.sin(now / 700) * 0.12);
  ctx.strokeStyle = '#ffcf6b';
  ctx.lineWidth = Math.max(2.4, cell * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-cell * 0.14, 0, cell * 0.13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-cell * 0.03, 0); ctx.lineTo(cell * 0.3, 0);
  ctx.moveTo(cell * 0.18, 0); ctx.lineTo(cell * 0.18, cell * 0.13);
  ctx.moveTo(cell * 0.3, 0); ctx.lineTo(cell * 0.3, cell * 0.17);
  ctx.stroke();
  ctx.restore();
}

function drawGate(ctx, px, py, cell, open, now) {
  ctx.save();
  ctx.translate(px, py);
  if (open) {
    ctx.fillStyle = 'rgba(125,90,46,0.35)';
    roundRect(ctx, cell * 0.08, cell * 0.06, cell * 0.84, cell * 0.12, 4); ctx.fill();
    ctx.restore();
    return;
  }
  ctx.fillStyle = 'rgba(20,14,6,0.55)';
  roundRect(ctx, cell * 0.07, cell * 0.07, cell * 0.86, cell * 0.86, 7); ctx.fill();
  ctx.strokeStyle = '#8a5a24';
  ctx.lineWidth = Math.max(2, cell * 0.055);
  roundRect(ctx, cell * 0.07, cell * 0.07, cell * 0.86, cell * 0.86, 7); ctx.stroke();
  ctx.strokeStyle = '#c9973f';
  ctx.lineWidth = Math.max(2.6, cell * 0.085);
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const bx = cell * (0.22 + i * 0.19);
    ctx.beginPath(); ctx.moveTo(bx, cell * 0.12); ctx.lineTo(bx, cell * 0.88); ctx.stroke();
  }
  ctx.strokeStyle = '#7d5a2e';
  ctx.lineWidth = Math.max(3, cell * 0.1);
  ctx.beginPath(); ctx.moveTo(cell * 0.1, cell * 0.3); ctx.lineTo(cell * 0.9, cell * 0.3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cell * 0.1, cell * 0.72); ctx.lineTo(cell * 0.9, cell * 0.72); ctx.stroke();
  // Padlock, gently swinging.
  ctx.save();
  ctx.translate(cell * 0.5, cell * 0.5);
  ctx.rotate(Math.sin(now / 650) * 0.07);
  ctx.strokeStyle = '#ffcf6b';
  ctx.lineWidth = Math.max(2, cell * 0.06);
  ctx.beginPath(); ctx.arc(0, -cell * 0.07, cell * 0.1, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = '#ffb84d';
  roundRect(ctx, -cell * 0.13, -cell * 0.07, cell * 0.26, cell * 0.24, 4); ctx.fill();
  ctx.fillStyle = '#6e4517';
  ctx.beginPath(); ctx.arc(0, cell * 0.03, cell * 0.04, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawTrap(ctx, cx, cy, cell, now) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(8,18,22,0.6)';
  roundRect(ctx, -cell * 0.36, -cell * 0.36, cell * 0.72, cell * 0.72, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(184,196,201,0.5)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, -cell * 0.36, -cell * 0.36, cell * 0.72, cell * 0.72, 6); ctx.stroke();
  const glint = 0.65 + 0.35 * Math.sin(now / 500 + cx);
  for (const [sx, sy] of [[-0.18, -0.14], [0.02, -0.2], [0.2, -0.1], [-0.12, 0.08], [0.12, 0.14], [-0.02, 0.24]]) {
    ctx.fillStyle = `rgba(205,220,226,${glint})`;
    ctx.beginPath();
    ctx.moveTo((sx - 0.07) * cell, (sy + 0.1) * cell);
    ctx.lineTo(sx * cell, (sy - 0.14) * cell);
    ctx.lineTo((sx + 0.07) * cell, (sy + 0.1) * cell);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawWisp(ctx, cx, cy, cell, now, phase) {
  const bob = Math.sin(now / 300 + phase) * cell * 0.07;
  const r = cell * 0.3;
  const glow = ctx.createRadialGradient(cx, cy + bob, 1, cx, cy + bob, cell * 0.85);
  glow.addColorStop(0, 'rgba(159,216,255,0.55)');
  glow.addColorStop(1, 'rgba(120,180,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy + bob, cell * 0.85, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.fillStyle = 'rgba(214,240,255,0.92)';
  ctx.beginPath();
  ctx.arc(0, -r * 0.25, r, Math.PI, 0);
  const wave = Math.sin(now / 160 + phase) * r * 0.16;
  ctx.lineTo(r, r * 0.75);
  ctx.quadraticCurveTo(r * 0.55, r * 0.45 + wave, r * 0.28, r * 0.8);
  ctx.quadraticCurveTo(0, r * 0.45 - wave, -r * 0.28, r * 0.8);
  ctx.quadraticCurveTo(-r * 0.55, r * 0.45 + wave, -r, r * 0.75);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#123a4d';
  ctx.beginPath();
  ctx.ellipse(-r * 0.34, -r * 0.3, r * 0.13, r * 0.2, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.34, -r * 0.3, r * 0.13, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, r * 0.08, r * 0.14, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawKeeper(ctx, cx, cy, cell, now, facing, moving) {
  const bob = moving ? Math.abs(Math.sin(now / 90)) * cell * 0.05 : Math.sin(now / 520) * cell * 0.02;
  const r = cell * 0.4;
  ctx.save();
  ctx.translate(cx, cy - bob);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(0, r * 0.95 + bob, r * 0.8, r * 0.26, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak
  const cloak = ctx.createLinearGradient(0, -r, 0, r);
  cloak.addColorStop(0, '#2e8f86'); cloak.addColorStop(1, '#175e5c');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.05);
  ctx.quadraticCurveTo(r * 0.95, -r * 0.55, r * 0.78, r * 0.92);
  ctx.quadraticCurveTo(0, r * 1.12, -r * 0.78, r * 0.92);
  ctx.quadraticCurveTo(-r * 0.95, -r * 0.55, 0, -r * 1.05);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,107,0.8)';
  ctx.lineWidth = Math.max(1.6, cell * 0.04);
  ctx.beginPath(); ctx.moveTo(-r * 0.6, r * 0.86); ctx.quadraticCurveTo(0, r * 1.04, r * 0.6, r * 0.86); ctx.stroke();
  // Hood and face
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(0, -r * 0.42, r * 0.46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1d6f6a';
  ctx.beginPath(); ctx.arc(0, -r * 0.52, r * 0.56, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillRect(-r * 0.56, -r * 0.56, r * 1.12, r * 0.16);
  const lookX = facing.x * r * 0.12, lookY = facing.y * r * 0.08;
  ctx.fillStyle = '#20303a';
  ctx.beginPath();
  ctx.arc(-r * 0.17 + lookX, -r * 0.4 + lookY, r * 0.07, 0, Math.PI * 2);
  ctx.arc(r * 0.17 + lookX, -r * 0.4 + lookY, r * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a96a4a';
  ctx.lineWidth = Math.max(1.2, cell * 0.03);
  ctx.beginPath(); ctx.arc(lookX, -r * 0.22 + lookY, r * 0.14, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  // Lantern held out toward the facing side.
  const lx = (facing.x === 0 ? 1 : facing.x) * r * 0.95;
  const ly = r * 0.18 + facing.y * r * 0.3 + Math.sin(now / 280) * r * 0.05;
  ctx.strokeStyle = '#8a5a24';
  ctx.lineWidth = Math.max(2, cell * 0.045);
  ctx.beginPath(); ctx.moveTo(facing.x * r * 0.3, r * 0.05); ctx.lineTo(lx, ly - r * 0.32); ctx.stroke();
  const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, r * 0.85);
  flame.addColorStop(0, 'rgba(255,230,170,0.95)');
  flame.addColorStop(0.45, 'rgba(255,154,61,0.55)');
  flame.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = flame;
  ctx.beginPath(); ctx.arc(lx, ly, r * 0.85, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6e4517';
  roundRect(ctx, lx - r * 0.2, ly - r * 0.34, r * 0.4, r * 0.1, 2); ctx.fill();
  roundRect(ctx, lx - r * 0.2, ly + r * 0.24, r * 0.4, r * 0.1, 2); ctx.fill();
  ctx.strokeStyle = '#ffcf6b';
  ctx.lineWidth = Math.max(1.6, cell * 0.035);
  roundRect(ctx, lx - r * 0.17, ly - r * 0.26, r * 0.34, r * 0.52, 3); ctx.stroke();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.moveTo(lx, ly - r * 0.18);
  ctx.quadraticCurveTo(lx + r * 0.13, ly + r * 0.02, lx, ly + r * 0.16);
  ctx.quadraticCurveTo(lx - r * 0.13, ly + r * 0.02, lx, ly - r * 0.18);
  ctx.fill();
  ctx.restore();
}

export function drawBoard(ctx, width, height, state, now) {
  const { vault, explored } = state;
  const g = boardGeometry(width, height, vault);
  state.geometry = g;
  ctx.clearRect(0, 0, width, height);
  const backdrop = ctx.createRadialGradient(width / 2, height / 2, 80, width / 2, height / 2, Math.max(width, height) * 0.75);
  backdrop.addColorStop(0, '#0e2b33');
  backdrop.addColorStop(1, '#050f14');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  if (state.shake > 0) {
    const s = state.shake * 7;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  // Stone frame around the vault.
  ctx.fillStyle = '#0a1f26';
  roundRect(ctx, g.ox - 13, g.oy - 13, g.w + 26, g.h + 26, 16); ctx.fill();
  ctx.strokeStyle = '#2c5a66';
  ctx.lineWidth = 2;
  roundRect(ctx, g.ox - 13, g.oy - 13, g.w + 26, g.h + 26, 16); ctx.stroke();

  drawFloor(ctx, g, vault, explored, now);

  // Hover / click path preview: dotted lantern trail.
  if (state.previewPath && state.previewPath.length > 1 && state.mode === 'playing') {
    ctx.fillStyle = 'rgba(255,207,107,0.85)';
    state.previewPath.slice(1).forEach((c, i) => {
      const r = Math.max(2, g.cell * 0.09) * (1 - i / (state.previewPath.length * 1.6));
      ctx.beginPath();
      ctx.arc(g.ox + (c.x + 0.5) * g.cell, g.oy + (c.y + 0.5) * g.cell, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  if (state.hoverCell && state.mode === 'playing') {
    ctx.strokeStyle = 'rgba(255,207,107,0.65)';
    ctx.lineWidth = 2;
    roundRect(ctx, g.ox + state.hoverCell.x * g.cell + 3, g.oy + state.hoverCell.y * g.cell + 3, g.cell - 6, g.cell - 6, 7);
    ctx.stroke();
  }

  const centre = (c) => [g.ox + (c.x + 0.5) * g.cell, g.oy + (c.y + 0.5) * g.cell];
  for (const trap of vault.traps) {
    if (!explored.has(trap.x + ',' + trap.y)) continue;
    const [cx, cy] = centre(trap);
    drawTrap(ctx, cx, cy, g.cell, now);
  }
  for (const gate of vault.gates) {
    drawGate(ctx, g.ox + gate.x * g.cell, g.oy + gate.y * g.cell, g.cell, gate.open, now);
  }
  vault.gems.forEach((gem, i) => {
    if (gem.taken || !explored.has(gem.x + ',' + gem.y)) return;
    const [cx, cy] = centre(gem);
    drawGem(ctx, cx, cy, g.cell, now, i * 1.3);
  });
  for (const keyItem of vault.keys) {
    if (keyItem.taken || !explored.has(keyItem.x + ',' + keyItem.y)) continue;
    const [cx, cy] = centre(keyItem);
    drawKey(ctx, cx, cy, g.cell, now);
  }
  const [ex, ey] = centre(vault.exit);
  drawExitDoor(ctx, ex, ey, g.cell, now, explored.has(vault.exit.x + ',' + vault.exit.y));
  // Start marker: a worn brass ring where the keeper entered.
  const [sx, sy] = centre(vault.start);
  ctx.strokeStyle = 'rgba(255,207,107,0.4)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.arc(sx, sy, g.cell * 0.34, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  drawWalls(ctx, g, vault, explored);

  vault.wisps.forEach((wisp, i) => {
    drawWisp(ctx, g.ox + (wisp.px + 0.5) * g.cell, g.oy + (wisp.py + 0.5) * g.cell, g.cell, now, i * 2.1);
  });

  const playerCx = g.ox + (state.player.px + 0.5) * g.cell;
  const playerCy = g.oy + (state.player.py + 0.5) * g.cell;
  drawKeeper(ctx, playerCx, playerCy, g.cell, now, state.player.facing, state.player.moving);

  // Lantern light: warm pool around the keeper, cool dark beyond.
  const flicker = 1 + Math.sin(now / 130) * 0.02 + Math.sin(now / 47) * 0.012;
  const lightR = g.cell * 4.6 * flicker;
  const light = ctx.createRadialGradient(playerCx, playerCy, g.cell * 0.4, playerCx, playerCy, lightR);
  light.addColorStop(0, 'rgba(255,190,100,0.20)');
  light.addColorStop(0.55, 'rgba(255,160,70,0.07)');
  light.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = light;
  ctx.beginPath(); ctx.arc(playerCx, playerCy, lightR, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  const shade = ctx.createRadialGradient(playerCx, playerCy, g.cell * 2.2, playerCx, playerCy, Math.max(width, height) * 0.72);
  shade.addColorStop(0, 'rgba(2,10,14,0)');
  shade.addColorStop(1, 'rgba(2,10,14,0.52)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  // Particles and floating score text.
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(g.ox + (p.x + 0.5) * g.cell, g.oy + (p.y + 0.5) * g.cell, p.r * g.cell, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = `800 ${Math.max(13, g.cell * 0.42)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(f.text, g.ox + (f.x + 0.5) * g.cell + 1.5, g.oy + (f.y + 0.5) * g.cell - (1 - f.life) * g.cell * 0.9 + 1.5);
    ctx.fillStyle = f.colour;
    ctx.fillText(f.text, g.ox + (f.x + 0.5) * g.cell, g.oy + (f.y + 0.5) * g.cell - (1 - f.life) * g.cell * 0.9);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

export function drawMinimap(ctx, size, state, now) {
  const { vault, explored } = state;
  ctx.clearRect(0, 0, size, size);
  const pad = 14;
  const cell = Math.min((size - pad * 2) / vault.cols, (size - pad * 2) / vault.rows);
  const ox = (size - cell * vault.cols) / 2;
  const oy = (size - cell * vault.rows) / 2;
  // Parchment
  const paper = ctx.createRadialGradient(size / 2, size / 2, 30, size / 2, size / 2, size * 0.72);
  paper.addColorStop(0, '#e9d9ae');
  paper.addColorStop(0.8, '#dcc491');
  paper.addColorStop(1, '#c9ab6d');
  ctx.fillStyle = paper;
  roundRect(ctx, 3, 3, size - 6, size - 6, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(122,90,40,0.65)';
  ctx.lineWidth = 2;
  roundRect(ctx, 3, 3, size - 6, size - 6, 12); ctx.stroke();
  ctx.fillStyle = 'rgba(122,90,40,0.10)';
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    ctx.arc(tileHash(i, 7) * size, tileHash(3, i) * size, 6 + tileHash(i, i) * 20, 0, Math.PI * 2);
    ctx.fill();
  }
  // Explored halls inked in; the rest is blank parchment.
  for (let y = 0; y < vault.rows; y++) {
    for (let x = 0; x < vault.cols; x++) {
      if (!explored.has(x + ',' + y)) continue;
      ctx.fillStyle = (x + y) % 2 ? 'rgba(70,110,105,0.34)' : 'rgba(70,110,105,0.26)';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.5, cell + 0.5);
    }
  }
  ctx.strokeStyle = '#4a3820';
  ctx.lineWidth = Math.max(1.6, cell * 0.16);
  ctx.lineCap = 'round';
  for (let y = 0; y < vault.rows; y++) {
    for (let x = 0; x < vault.cols; x++) {
      if (!explored.has(x + ',' + y)) continue;
      const w = vault.walls[y * vault.cols + x];
      const px = ox + x * cell, py = oy + y * cell;
      ctx.beginPath();
      if (w & 1) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (w & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (y === vault.rows - 1 && (w & 4)) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (x === vault.cols - 1 && (w & 2)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      ctx.stroke();
    }
  }
  const dot = (c, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(ox + (c.x + 0.5) * cell, oy + (c.y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const gem of vault.gems) if (!gem.taken && explored.has(gem.x + ',' + gem.y)) dot(gem, '#128a80', cell * 0.2);
  for (const keyItem of vault.keys) if (!keyItem.taken && explored.has(keyItem.x + ',' + keyItem.y)) dot(keyItem, '#b57708', cell * 0.24);
  for (const gate of vault.gates) if (!gate.open && explored.has(gate.x + ',' + gate.y)) {
    ctx.fillStyle = '#7d4a12';
    ctx.fillRect(ox + gate.x * cell + cell * 0.18, oy + gate.y * cell + cell * 0.18, cell * 0.64, cell * 0.64);
  }
  if (explored.has(vault.exit.x + ',' + vault.exit.y)) {
    const ex = ox + (vault.exit.x + 0.5) * cell, ey = oy + (vault.exit.y + 0.5) * cell;
    ctx.fillStyle = '#e08a2e';
    ctx.beginPath(); ctx.arc(ex, ey, cell * 0.42 + Math.sin(now / 300) * 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.font = `800 ${Math.max(9, cell * 0.62)}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('X', ex, ey + 0.5);
    ctx.textBaseline = 'alphabetic';
  }
  // Keeper: ember dot with a breathing ring.
  const px = ox + (state.player.px + 0.5) * cell;
  const py = oy + (state.player.py + 0.5) * cell;
  ctx.strokeStyle = 'rgba(224,110,30,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px, py, cell * 0.5 + Math.sin(now / 280) * 1.6, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#e86a10';
  ctx.beginPath(); ctx.arc(px, py, Math.max(3, cell * 0.3), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath(); ctx.arc(px, py, Math.max(1.4, cell * 0.13), 0, Math.PI * 2); ctx.fill();
  // Compass rose doodle in the corner, like a hand-drawn chart.
  ctx.save();
  ctx.translate(size - 34, 34);
  ctx.strokeStyle = 'rgba(122,90,40,0.8)';
  ctx.fillStyle = 'rgba(122,90,40,0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -15); ctx.lineTo(4, 0); ctx.lineTo(0, 15); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
  ctx.font = '800 10px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -19);
  ctx.restore();
}

export function drawCompass(ctx, size, angle, now) {
  ctx.clearRect(0, 0, size, size);
  const c = size / 2, r = size / 2 - 4;
  const face = ctx.createRadialGradient(c - r * 0.3, c - r * 0.3, 4, c, c, r);
  face.addColorStop(0, '#f4e7c3');
  face.addColorStop(1, '#cdb27c');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a5a24';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(c, c, r - 1.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#6e4517';
  ctx.font = `800 ${size * 0.17}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('N', c, c - r * 0.72);
  ctx.fillText('S', c, c + r * 0.74);
  ctx.fillText('E', c + r * 0.72, c);
  ctx.fillText('W', c - r * 0.72, c);
  ctx.textBaseline = 'alphabetic';
  const wobble = Math.sin(now / 620) * 0.03;
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(angle + wobble);
  ctx.fillStyle = '#d94f30';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.78); ctx.lineTo(r * 0.16, 0); ctx.lineTo(-r * 0.16, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d7d88';
  ctx.beginPath();
  ctx.moveTo(0, r * 0.62); ctx.lineTo(r * 0.13, 0); ctx.lineTo(-r * 0.13, 0);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#8a5a24';
  ctx.beginPath(); ctx.arc(c, c, size * 0.07, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffcf6b';
  ctx.beginPath(); ctx.arc(c, c, size * 0.035, 0, Math.PI * 2); ctx.fill();
}

export { DIRS };
