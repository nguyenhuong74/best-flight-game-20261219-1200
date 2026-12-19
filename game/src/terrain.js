// terrain.js — the valley the courier flies over, and the pseudo-3D ground
// renderer: patchwork fields, a river, a road, pine forest, the village of
// Amberwick, the home runway and a ring of dawn mountains. Everything is a
// deterministic function of world coordinates, so the valley never changes.

import { clamp, lerp } from './flight-model.js';

export const RUNWAY = { x: 0, z: 0, length: 620, width: 46, heading: 0 };
export const VILLAGE = { x: 1150, z: -1750, radius: 330 };
export const CARGO_TARGET = { x: 1150, z: -1750 };

// Small integer hash: same field, same colour, every flight.
export function hash2(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

// The river S-curves down the valley floor.
export function riverCenterX(z) {
  return 620 + Math.sin(z * 0.00055) * 520 + Math.sin(z * 0.0017 + 2.1) * 160;
}
// The coast road follows it loosely, on the west bank.
export function roadCenterX(z) {
  return riverCenterX(z) - 300 + Math.sin(z * 0.0009 + 0.7) * 90;
}

const FIELD_COLOURS = [
  '#7d9b4a', '#93a94f', '#b5a653', '#6d8f43', '#c2b06a',
  '#87a05a', '#a98f4e', '#5f8442', '#bfae72', '#7fa055',
];

// What is on the ground at a world point? Returns a colour key.
export function groundKind(x, z) {
  // Runway strip and its apron.
  if (Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 + 26 &&
      z > -RUNWAY.length / 2 - 60 && z < RUNWAY.length / 2 + 60) return 'apron';
  // Village streets and gardens.
  const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  if (dv < VILLAGE.radius) return hash2(Math.floor(x / 90), Math.floor(z / 90)) > 0.42 ? 'village' : 'garden';
  // River and its pale banks.
  const dr = Math.abs(x - riverCenterX(z));
  if (dr < 62) return 'river';
  if (dr < 92) return 'bank';
  // Road.
  if (Math.abs(x - roadCenterX(z)) < 17) return 'road';
  // Pine forest belts on the rising ground east and west.
  const cell = hash2(Math.floor(x / 420), Math.floor(z / 420));
  if ((Math.abs(x) > 2100 || cell > 0.86) && hash2(Math.floor(x / 130), Math.floor(z / 130)) > 0.35) return 'forest';
  return 'field';
}

export function groundColour(x, z, shade) {
  const kind = groundKind(x, z);
  let base;
  if (kind === 'river') base = [74, 128, 160];
  else if (kind === 'bank') base = [196, 178, 132];
  else if (kind === 'road') base = [112, 104, 96];
  else if (kind === 'apron') base = [128, 124, 112];
  else if (kind === 'village') base = [176, 138, 102];
  else if (kind === 'garden') base = [104, 140, 74];
  else if (kind === 'forest') base = [52, 92, 58];
  else {
    const hex = FIELD_COLOURS[Math.floor(hash2(Math.floor(x / 340), Math.floor(z / 340)) * FIELD_COLOURS.length)];
    base = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    // Plough stripes inside big fields, readable from the air.
    if (Math.floor(x / 34) % 2 === 0) base = base.map((c) => c * 0.93);
  }
  // Dawn haze: far ground melts toward the amber horizon.
  const haze = [238, 176, 128];
  const t = clamp(shade, 0, 1) * 0.24;
  const r = Math.round(lerp(base[0], haze[0], t));
  const g = Math.round(lerp(base[1], haze[1], t));
  const b = Math.round(lerp(base[2], haze[2], t));
  return `rgb(${r},${g},${b})`;
}

// Camera: behind and above the aircraft, looking along its heading.
// project() maps a world point to screen space; returns null behind us.
export function makeCamera(plane, width, height) {
  const focal = height * 1.05;
  const horizonY = height * 0.46 + Math.sin(plane.pitch) * height * 0.85;
  const sinH = Math.sin(plane.heading), cosH = Math.cos(plane.heading);
  const camAlt = plane.alt + 7;
  return {
    focal, horizonY, camAlt,
    project(x, y, z) {
      const dx = x - plane.x, dz = z - plane.z;
      const fwd = dx * sinH - dz * cosH;      // metres ahead of the nose
      const right = dx * cosH + dz * sinH;    // metres to starboard
      if (fwd < 6) return null;
      const sx = width / 2 + (right / fwd) * focal;
      const sy = horizonY + ((camAlt - y) / fwd) * focal;
      return { x: sx, y: sy, fwd, right, scale: focal / fwd };
    },
  };
}

// Paint the ground as perspective quads, far rows first. Lateral span grows
// with distance so the fields fill the frame edge to edge.
export function drawGround(ctx, plane, cam, width, height) {
  const sinH = Math.sin(plane.heading), cosH = Math.cos(plane.heading);
  const rows = [];
  let fwd = 26;
  while (fwd < 9800) { rows.push(fwd); fwd *= 1.15; }
  const cols = 26;
  for (let r = rows.length - 2; r >= 0; r--) {
    const f0 = rows[r], f1 = rows[r + 1];
    const span0 = f0 * 1.9 + 120, span1 = f1 * 1.9 + 120;
    for (let c = 0; c < cols; c++) {
      const t0 = c / cols * 2 - 1, t1 = (c + 1) / cols * 2 - 1;
      const corners = [
        [t0 * span0, f0], [t1 * span0, f0], [t1 * span1, f1], [t0 * span1, f1],
      ].map(([right, f]) => {
        const wx = plane.x + right * cosH + f * sinH;
        const wz = plane.z + right * sinH - f * cosH;
        return { wx, wz, p: cam.project(wx, 0, wz) };
      });
      if (corners.some((k) => !k.p)) continue;
      const midX = (corners[0].wx + corners[2].wx) / 2;
      const midZ = (corners[0].wz + corners[2].wz) / 2;
      ctx.fillStyle = groundColour(midX, midZ, clamp(f0 / 7200, 0, 1));
      ctx.beginPath();
      ctx.moveTo(corners[0].p.x, corners[0].p.y + 1);
      for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].p.x, corners[i].p.y + 1);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// A flat quad on the ground between world corners, for runway and targets.
export function drawGroundQuad(ctx, cam, pts, fill) {
  const projected = pts.map(([x, z]) => cam.project(x, 0, z));
  if (projected.some((p) => !p)) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(projected[0].x, projected[0].y);
  for (let i = 1; i < projected.length; i++) ctx.lineTo(projected[i].x, projected[i].y);
  ctx.closePath();
  ctx.fill();
  return true;
}

// The home runway: dark strip, threshold bars, centreline dashes, edge lights.
export function drawRunway(ctx, cam, time) {
  const { x, z, length, width } = RUNWAY;
  const hw = width / 2, hl = length / 2;
  drawGroundQuad(ctx, cam, [[x - hw, z - hl], [x + hw, z - hl], [x + hw, z + hl], [x - hw, z + hl]], '#3c4048');
  // Threshold piano keys at the north end.
  for (let i = 0; i < 6; i++) {
    const kx = x - hw + 4 + i * (width - 8) / 6;
    drawGroundQuad(ctx, cam, [[kx, z - hl + 6], [kx + 4.6, z - hl + 6], [kx + 4.6, z - hl + 42], [kx, z - hl + 42]], '#e8e4d8');
  }
  // Centreline dashes.
  for (let d = -hl + 70; d < hl - 40; d += 64) {
    drawGroundQuad(ctx, cam, [[x - 1.6, z + d], [x + 1.6, z + d], [x + 1.6, z + d + 34], [x - 1.6, z + d + 34]], '#f2ecd8');
  }
  // Edge lights, warm against the dawn.
  for (let d = -hl; d <= hl; d += 62) {
    for (const side of [-1, 1]) {
      const p = cam.project(x + side * (hw + 7), 1.2, z + d);
      if (!p || p.fwd > 2600) continue;
      const glow = 0.75 + 0.25 * Math.sin(time * 3 + d * 0.05);
      ctx.fillStyle = `rgba(255,196,92,${0.85 * glow})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * 1.5, 1, 5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Approach lights leading in from the south.
  for (let i = 1; i <= 6; i++) {
    const p = cam.project(x, 1.2, z + hl + i * 46);
    if (!p) continue;
    ctx.fillStyle = 'rgba(255,230,170,0.95)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.scale * 1.8, 1, 6), 0, Math.PI * 2);
    ctx.fill();
  }
}

// Houses of Amberwick: walls, pitched roofs, lit windows, church spire.
export function villageHouses() {
  const houses = [];
  for (let i = 0; i < 46; i++) {
    const a = hash2(i, 7) * Math.PI * 2;
    const r = 40 + hash2(i, 11) * (VILLAGE.radius - 70);
    houses.push({
      x: VILLAGE.x + Math.cos(a) * r,
      z: VILLAGE.z + Math.sin(a) * r * 0.82,
      w: 20 + hash2(i, 13) * 18,
      h: 13 + hash2(i, 17) * 12,
      roof: ['#8a4a3a', '#7a4234', '#96523e', '#6e4a3c'][i % 4],
      wall: ['#e6d7ba', '#dcc7a4', '#efe3c8', '#d8bfa0'][i % 4],
    });
  }
  return houses;
}

export function drawVillage(ctx, cam, houses) {
  const sorted = houses
    .map((h) => ({ h, p: cam.project(h.x, 0, h.z) }))
    .filter((o) => o.p && o.p.fwd < 3400)
    .sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { h, p } of sorted) {
    const w = h.w * p.scale, wallH = h.h * p.scale;
    if (w < 2) continue;
    ctx.fillStyle = h.wall;
    ctx.fillRect(p.x - w / 2, p.y - wallH, w, wallH);
    ctx.fillStyle = h.roof;
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.62, p.y - wallH);
    ctx.lineTo(p.x, p.y - wallH - w * 0.34);
    ctx.lineTo(p.x + w * 0.62, p.y - wallH);
    ctx.closePath();
    ctx.fill();
    // Lit windows: somebody is up making tea.
    ctx.fillStyle = 'rgba(255,205,110,0.95)';
    const win = Math.max(1.4, w * 0.09);
    ctx.fillRect(p.x - w * 0.28, p.y - wallH * 0.62, win, win * 1.3);
    ctx.fillRect(p.x + w * 0.16, p.y - wallH * 0.62, win, win * 1.3);
  }
  // Church spire at the village heart.
  const spire = cam.project(VILLAGE.x, 0, VILLAGE.z);
  if (spire && spire.fwd < 3400) {
    const w = 26 * spire.scale, h = 74 * spire.scale;
    ctx.fillStyle = '#cfc0a4';
    ctx.fillRect(spire.x - w / 2, spire.y - h * 0.55, w, h * 0.55);
    ctx.fillStyle = '#4e5a66';
    ctx.beginPath();
    ctx.moveTo(spire.x - w * 0.66, spire.y - h * 0.55);
    ctx.lineTo(spire.x, spire.y - h);
    ctx.lineTo(spire.x + w * 0.66, spire.y - h * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,214,130,0.95)';
    ctx.fillRect(spire.x - w * 0.12, spire.y - h * 0.44, w * 0.24, h * 0.16);
  }
}

// Pine trees scattered through the forest belts and field edges.
export function drawTrees(ctx, plane, cam) {
  const cell = 150;
  const cx = Math.floor(plane.x / cell), cz = Math.floor(plane.z / cell);
  const trees = [];
  for (let i = -14; i <= 14; i++) {
    for (let j = -14; j <= 14; j++) {
      const gx = cx + i, gz = cz + j;
      if (hash2(gx, gz) < 0.45) continue;
      const x = gx * cell + hash2(gx, gz + 99) * cell;
      const z = gz * cell + hash2(gx + 57, gz) * cell;
      const kind = groundKind(x, z);
      if (kind !== 'forest' && kind !== 'garden' && hash2(gx, gz + 31) < 0.8) continue;
      const p = cam.project(x, 0, z);
      if (p && p.fwd > 40 && p.fwd < 2400) trees.push({ x, z, p, s: 0.8 + hash2(gx, gz + 7) * 0.7 });
    }
  }
  trees.sort((a, b) => b.p.fwd - a.p.fwd);
  for (const t of trees) {
    const h = 26 * t.s * t.p.scale, w = h * 0.42;
    if (h < 2) continue;
    ctx.fillStyle = '#5a4230';
    ctx.fillRect(t.p.x - w * 0.06, t.p.y - h * 0.22, w * 0.12, h * 0.22);
    ctx.fillStyle = '#2f5c3a';
    for (let tier = 0; tier < 3; tier++) {
      const ty = t.p.y - h * (0.18 + tier * 0.26);
      const tw = w * (1 - tier * 0.26);
      ctx.beginPath();
      ctx.moveTo(t.p.x - tw / 2, ty);
      ctx.lineTo(t.p.x, ty - h * 0.4);
      ctx.lineTo(t.p.x + tw / 2, ty);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// Dawn sky: layered gradient, sun with halo, drifting cloud banks, mountains.
export function drawSky(ctx, plane, cam, width, height, time) {
  const horizon = cam.horizonY;
  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  sky.addColorStop(0, '#2c2a55');
  sky.addColorStop(0.38, '#6a4a78');
  sky.addColorStop(0.68, '#c96f5e');
  sky.addColorStop(0.9, '#f2a65e');
  sky.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, Math.max(horizon, 0) + 2);
  // Below-horizon haze base so ground edges never show page background.
  ctx.fillStyle = '#e8b184';
  ctx.fillRect(0, Math.max(horizon, 0), width, height);

  // Sun low in the east: it slides across the sky as you turn.
  const sunBearing = 1.25; // east-ish
  let rel = sunBearing - plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.5) {
    const sx = width / 2 + Math.tan(rel) * cam.focal;
    const sy = horizon - height * 0.13 + Math.sin(plane.pitch) * height * 0.4;
    const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, height * 0.42);
    halo.addColorStop(0, 'rgba(255,226,160,0.95)');
    halo.addColorStop(0.25, 'rgba(255,180,100,0.45)');
    halo.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath();
    ctx.arc(sx, sy, height * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }

  drawMountainRing(ctx, plane, cam, width, height);
  drawClouds(ctx, plane, cam, width, height, time);
}

// A jagged ridge on the horizon that parallaxes as the heading swings.
export function drawMountainRing(ctx, plane, cam, width, height) {
  const horizon = cam.horizonY;
  ctx.beginPath();
  ctx.moveTo(0, horizon + 2);
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const bearing = plane.heading + (frac - 0.5) * 2.2;
    const peak = hash2(Math.floor(bearing * 9.2), 41);
    const peak2 = hash2(Math.floor(bearing * 23.7), 43);
    const h = height * (0.05 + peak * 0.11 + peak2 * 0.045);
    ctx.lineTo(frac * width, horizon - h);
  }
  ctx.lineTo(width, horizon + 2);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, horizon - height * 0.2, 0, horizon);
  grad.addColorStop(0, '#5d4a72');
  grad.addColorStop(1, '#8a6280');
  ctx.fillStyle = grad;
  ctx.fill();
  // Snow catching first light on the tallest teeth.
  ctx.fillStyle = 'rgba(255,224,196,0.75)';
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const bearing = plane.heading + (frac - 0.5) * 2.2;
    const peak = hash2(Math.floor(bearing * 9.2), 41);
    if (peak < 0.78) continue;
    const h = height * (0.05 + peak * 0.11 + hash2(Math.floor(bearing * 23.7), 43) * 0.045);
    const x = frac * width, y = horizon - h;
    ctx.beginPath();
    ctx.moveTo(x - 9, y + 12);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 9, y + 12);
    ctx.lineTo(x + 3, y + 8);
    ctx.lineTo(x, y + 13);
    ctx.lineTo(x - 4, y + 8);
    ctx.closePath();
    ctx.fill();
  }
}

// Flat-bottomed dawn clouds drifting slowly east, lit from beneath.
export function drawClouds(ctx, plane, cam, width, height, time) {
  for (let i = 0; i < 17; i++) {
    const seedA = hash2(i, 101), seedB = hash2(i, 103), seedC = hash2(i, 107);
    const wx = (seedA - 0.5) * 9000 + ((time * 6 + i * 977) % 9000) - 4500;
    const wz = plane.z - 800 - seedB * 4200;
    const wy = 330 + seedC * 260;
    const p = cam.project(plane.x + (wx - plane.x) * 0.55, wy, wz);
    if (!p || p.y < -80 || p.y > cam.horizonY) continue;
    const w = clamp(280 * p.scale, 50, 310);
    const h = w * 0.22;
    ctx.fillStyle = 'rgba(255,205,180,0.34)';
    for (let puff = 0; puff < 5; puff++) {
      const px = p.x + (puff - 2) * w * 0.2;
      const pr = w * (0.16 + hash2(i, puff) * 0.1);
      ctx.beginPath();
      ctx.ellipse(px, p.y - pr * 0.35, pr, pr * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(214,140,140,0.4)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + h * 0.12, w * 0.48, h * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}
