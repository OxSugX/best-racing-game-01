// Velocity Rush — all canvas drawing.
//
// Top-down view: a pre-rendered backdrop per track (grass, trees, stands),
// the asphalt ribbon with edge lines and a dashed centre, a checkered
// start/finish band, skid marks and drift smoke, and three car silhouettes
// (coupe, open-wheel, hatch) so the cars read apart at a glance. The HUD
// itself is DOM (see index.html); this file draws the world and the minimap.

import { mulberry32 } from './config.js';

/** World bounds of a track's centreline, with a margin for the scenery. */
export function worldBounds(track, margin = 260) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of track.points) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return {
    x: minX - margin,
    y: minY - margin,
    w: maxX - minX + margin * 2,
    h: maxY - minY + margin * 2,
  };
}

/** Distance from (x, y) to the nearest centreline sample point. */
function distanceToCentreline(track, x, y) {
  let best = Infinity;
  for (const p of track.points) {
    const dx = p[0] - x;
    const dy = p[1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/**
 * Pre-render the scenery once per track: ground, speckles, trees kept off the
 * ribbon, tyre stacks by the corners and a grandstand by the start line.
 * Seeded, so the same track always looks the same.
 */
export function buildBackdrop(track, seed) {
  const bounds = worldBounds(track);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(bounds.w);
  canvas.height = Math.ceil(bounds.h);
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);
  const ox = bounds.x;
  const oy = bounds.y;

  ctx.fillStyle = track.ground;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Ground speckle.
  for (let i = 0; i < 2600; i++) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    ctx.fillStyle = rng() < 0.5 ? track.groundDark : track.ground;
    ctx.globalAlpha = 0.25 + rng() * 0.3;
    ctx.fillRect(x, y, 2 + rng() * 3, 2 + rng() * 3);
  }
  ctx.globalAlpha = 1;

  // Trees: dark canopy with a lighter crown, never on the ribbon.
  for (let i = 0; i < 90; i++) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    if (distanceToCentreline(track, x + ox, y + oy) < track.halfWidth + 55) continue;
    const r = 12 + rng() * 16;
    ctx.fillStyle = '#2f5233';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f6b3f';
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tyre stacks guarding the outside of the tight corners.
  ctx.fillStyle = '#22242a';
  for (let i = 0; i < track.points.length; i += 7) {
    const a = track.angles[i];
    const b = track.angles[(i + 6) % track.points.length];
    let turn = b - a;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    if (Math.abs(turn) < 0.22) continue;
    const p = track.points[i];
    const side = turn > 0 ? 1 : -1;
    const nx = -Math.sin(a) * side;
    const ny = Math.cos(a) * side;
    const x = p[0] + nx * (track.halfWidth + 26) - ox;
    const y = p[1] + ny * (track.halfWidth + 26) - oy;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3d46';
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22242a';
  }

  // Grandstand beside the start line.
  const start = track.points[0];
  const sa = track.angles[0];
  const gx = start[0] - Math.sin(sa) * (track.halfWidth + 70) - ox;
  const gy = start[1] + Math.cos(sa) * (track.halfWidth + 70) - oy;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(sa);
  ctx.fillStyle = '#7a828e';
  ctx.fillRect(-90, -26, 180, 52);
  ctx.fillStyle = '#5d646e';
  for (let r = 0; r < 4; r++) ctx.fillRect(-84, -20 + r * 12, 168, 7);
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(-90, -30, 180, 5);
  ctx.restore();

  return { canvas, bounds };
}

/** Ribbon polygon: centreline offset to both sides by the half width. */
function ribbonPath(ctx, track) {
  const pts = track.points;
  const n = pts.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = track.angles[i];
    const x = pts[i][0] + -Math.sin(a) * track.halfWidth;
    const y = pts[i][1] + Math.cos(a) * track.halfWidth;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = n - 1; i >= 0; i--) {
    const a = track.angles[i];
    const x = pts[i][0] - -Math.sin(a) * track.halfWidth;
    const y = pts[i][1] - Math.cos(a) * track.halfWidth;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** The checkered start/finish band across the ribbon at sample 0. */
function drawStartLine(ctx, track) {
  const p = track.points[0];
  const a = track.angles[0];
  const nx = -Math.sin(a);
  const ny = Math.cos(a);
  const cols = 8;
  const rows = 2;
  const cellW = (track.width / cols) | 0;
  const cellH = 14;
  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.rotate(a);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f2e8' : '#15161a';
      ctx.fillRect(-track.halfWidth + c * cellW, -cellH + r * cellH, cellW + 1, cellH);
    }
  }
  ctx.restore();
}

/** One car, top-down, drawn facing +x then rotated to its heading. */
export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 20, 12, car.heading, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.heading);

  const body = car.body || 'coupe';
  ctx.fillStyle = car.dark;
  if (body === 'openwheel') {
    // Four exposed wheels + a narrow body + wings.
    ctx.fillRect(-15, -11, 8, 5);
    ctx.fillRect(-15, 6, 8, 5);
    ctx.fillRect(7, -11, 8, 5);
    ctx.fillRect(7, 6, 8, 5);
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(16, -5);
    ctx.lineTo(10, -3);
    ctx.lineTo(-12, -3);
    ctx.lineTo(-16, -6);
    ctx.lineTo(-16, 6);
    ctx.lineTo(-12, 3);
    ctx.lineTo(10, 3);
    ctx.lineTo(16, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = car.dark;
    ctx.fillRect(-19, -8, 3, 16);
    ctx.fillRect(15, -8, 3, 16);
  } else if (body === 'hatch') {
    ctx.beginPath();
    ctx.roundRect(-15, -10, 30, 20, 7);
    ctx.fill();
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(-13, -8, 26, 16, 6);
    ctx.fill();
    ctx.fillStyle = '#20242c';
    ctx.fillRect(-2, -7, 9, 14);
    ctx.fillStyle = car.dark;
    ctx.fillRect(11, -9, 4, 18);
  } else {
    // Coupe: long nose, cabin, spoiler.
    ctx.beginPath();
    ctx.roundRect(-17, -9, 34, 18, 6);
    ctx.fill();
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(17, -7);
    ctx.lineTo(6, -8);
    ctx.lineTo(-14, -8);
    ctx.lineTo(-17, -5);
    ctx.lineTo(-17, 5);
    ctx.lineTo(-14, 8);
    ctx.lineTo(6, 8);
    ctx.lineTo(17, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#20242c';
    ctx.beginPath();
    ctx.roundRect(-4, -6, 10, 12, 3);
    ctx.fill();
    ctx.fillStyle = car.dark;
    ctx.fillRect(-18, -10, 3, 20);
  }

  // Headlight dots so the nose reads at speed.
  ctx.fillStyle = '#fff6c9';
  ctx.fillRect(15, -6, 2, 3);
  ctx.fillRect(15, 3, 2, 3);
  ctx.restore();

  // Name tag above rivals; a YOU chevron above the player.
  ctx.save();
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  if (car.isPlayer) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(car.x, car.y - 30);
    ctx.lineTo(car.x - 6, car.y - 40);
    ctx.lineTo(car.x + 6, car.y - 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText('YOU', car.x, car.y - 44);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(car.name, car.x, car.y - 30);
  }
  ctx.restore();
}

/** The whole world: backdrop, ribbon, marks, smoke, cars, speed lines. */
export function drawScene(ctx, race, view, width, height) {
  const track = race.track;
  const backdrop = race.backdrop;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = track.ground;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const shakeX = race.shake > 0 ? (race.rng() - 0.5) * race.shake : 0;
  const shakeY = race.shake > 0 ? (race.rng() - 0.5) * race.shake : 0;
  ctx.translate(width / 2, height / 2);
  ctx.scale(view.zoom, view.zoom);
  ctx.translate(-view.x + shakeX, -view.y + shakeY);

  ctx.drawImage(backdrop.canvas, backdrop.bounds.x, backdrop.bounds.y);

  // Asphalt ribbon with a pale edge.
  ribbonPath(ctx, track);
  ctx.fillStyle = track.asphalt;
  ctx.fill();
  ctx.strokeStyle = track.asphaltEdge;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Dashed centre line.
  ctx.beginPath();
  for (let i = 0; i < track.points.length; i++) {
    const p = track.points[i];
    if (i === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(232,228,216,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  ctx.stroke();
  ctx.setLineDash([]);

  drawStartLine(ctx, track);

  // Skid marks: dark, fading.
  ctx.lineCap = 'round';
  for (const mark of race.skids) {
    ctx.strokeStyle = `rgba(12,12,14,${(mark.alpha * 0.55).toFixed(3)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  }

  // Drift smoke: soft grey puffs.
  for (const puff of race.smoke) {
    ctx.fillStyle = `rgba(210,210,205,${(puff.alpha * 0.5).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cars: rivals first, player on top.
  const ordered = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of ordered) drawCar(ctx, car);

  ctx.restore();

  // Speed lines at the screen edges when the player is flat out.
  const player = race.cars[0];
  if (player && Math.abs(player.speed) > player.topSpeed * 0.72 && race.phase === 'race') {
    const strength = (Math.abs(player.speed) / player.topSpeed - 0.72) / 0.28;
    ctx.strokeStyle = `rgba(255,255,255,${(0.35 * strength).toFixed(3)})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const edge = i % 2 === 0;
      const y = ((i * 97 + race.frame * 7) % height) | 0;
      const len = 40 + strength * 70;
      ctx.beginPath();
      if (edge) {
        ctx.moveTo(0, y);
        ctx.lineTo(len, y);
      } else {
        ctx.moveTo(width, y);
        ctx.lineTo(width - len, y);
      }
      ctx.stroke();
    }
  }
}

/** Minimap: the ribbon scaled into a small canvas, dots for the cars. */
export function drawMinimap(canvas, race) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const bounds = race.backdrop.bounds;
  const scale = Math.min(w / bounds.w, h / bounds.h) * 0.94;
  const ox = (w - bounds.w * scale) / 2;
  const oy = (h - bounds.h * scale) / 2;
  const px = (x) => ox + (x - bounds.x) * scale;
  const py = (y) => oy + (y - bounds.y) * scale;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(10,12,16,0.55)';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 10);
  ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < race.track.points.length; i++) {
    const p = race.track.points[i];
    if (i === 0) ctx.moveTo(px(p[0]), py(p[1]));
    else ctx.lineTo(px(p[0]), py(p[1]));
  }
  ctx.closePath();
  ctx.strokeStyle = '#e8e4d8';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.isPlayer ? 4.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px(car.x), py(car.y), 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
