// hud.js — instruments lit against the dawn: compass tape, speed and
// altitude tapes, an artificial horizon, throttle/fuel/hull gauges, a
// valley minimap, mission banner and warning lamps. Plus title, help,
// pause and sortie-report overlays.

import { clamp, headingDeg, STALL_SPEED } from './flight-model.js';
import { MISSION_DEFS, RINGS, objectiveReadout } from './missions.js';
import { RUNWAY, VILLAGE, riverCenterX } from './terrain.js';

const PANEL = 'rgba(24,20,34,0.78)';
const BRASS = '#d9a85c';
const CREAM = '#f6ead2';
const AMBER = '#ffb84d';
const RED = '#ff5a44';
const GREEN = '#6fe08a';

function panelBox(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = 'rgba(217,168,92,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour = CREAM, align = 'center', weight = 'bold') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px Georgia, serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

// Compass tape across the top with cardinal letters and an objective bug.
export function drawCompassTape(ctx, plane, state, width) {
  const w = Math.min(520, width * 0.44), x = width / 2 - w / 2, y = 14;
  panelBox(ctx, x, y, w, 44, 10);
  const hdg = headingDeg(plane.heading);
  const pxPerDeg = w / 110;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 3, w - 8, 38, 8);
  ctx.clip();
  const firstTick = Math.floor((hdg - 60) / 5) * 5;
  for (let tick = firstTick; tick <= hdg + 60; tick += 5) {
    let deg = tick % 360;
    if (deg < 0) deg += 360;
    const d = tick - hdg;
    const tx = width / 2 + d * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? CREAM : 'rgba(246,234,210,0.45)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + 34);
    ctx.lineTo(tx, y + (major ? 22 : 28));
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      label(ctx, names[deg] ?? String(deg / 10).padStart(2, '0'), tx, y + 13, deg % 90 === 0 ? 17 : 12,
        deg % 90 === 0 ? AMBER : CREAM);
    }
  }
  // Objective bug: amber diamond where the next job lies.
  const obj = objectiveReadout(state, plane);
  const bugDeg = clamp(obj.offBy * 180 / Math.PI, -54, 54);
  const bx = width / 2 + bugDeg * pxPerDeg;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(bx, y + 38);
  ctx.lineTo(bx - 6, y + 48);
  ctx.lineTo(bx + 6, y + 48);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Fixed lubber line and digital heading.
  ctx.fillStyle = '#fff6e0';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 7, y + 2);
  ctx.lineTo(width / 2 + 7, y + 2);
  ctx.lineTo(width / 2, y + 13);
  ctx.closePath();
  ctx.fill();
  label(ctx, `HDG ${String(hdg).padStart(3, '0')}°`, width / 2, y + 62, 17, '#fff6e0');
}

// Vertical tape (speed left, altitude right) with a boxed digital readout.
function drawTape(ctx, x, y, h, value, step, title, unit, dangerBelow = null) {
  const w = 86;
  panelBox(ctx, x, y, w, h, 10);
  label(ctx, title, x + w / 2, y + 16, 13, BRASS);
  const pxPerUnit = h / (step * 7);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 26, w - 6, h - 58, 6);
  ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 - (v - value) * pxPerUnit;
    if (ty < y + 24 || ty > y + h - 30) continue;
    const danger = dangerBelow !== null && v <= dangerBelow;
    ctx.strokeStyle = danger ? RED : 'rgba(246,234,210,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w - 22, ty);
    ctx.lineTo(x + w - 8, ty);
    ctx.stroke();
    label(ctx, String(v), x + w - 40, ty, 14, danger ? RED : CREAM, 'right');
  }
  if (dangerBelow !== null) {
    const dy = y + h / 2 - (dangerBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,90,68,0.28)';
    ctx.fillRect(x + w - 10, Math.max(dy, y + 26), 6, y + h - 32 - Math.max(dy, y + 26));
  }
  ctx.restore();
  // Digital window.
  ctx.fillStyle = '#14101f';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x + 8, y + h / 2 - 17, w - 16, 34, 6);
  ctx.fill();
  ctx.stroke();
  label(ctx, `${Math.round(value)}`, x + w / 2 - 8, y + h / 2 + 1, 24, '#fff6e0');
  label(ctx, unit, x + w - 18, y + h / 2 + 4, 11, BRASS);
}

export function drawSpeedAltTapes(ctx, plane, width, height) {
  const h = Math.min(330, height * 0.46);
  const y = height * 0.30;
  const knots = plane.speed * 1.944;
  drawTape(ctx, 18, y, h, knots, 10, 'SPD', 'kt', Math.round(STALL_SPEED * 1.944));
  drawTape(ctx, width - 104, y, h, plane.alt * 3.281, 100, 'ALT', 'ft');
  // Variometer needle under the altitude tape.
  const vx = width - 61, vy = y + h + 34;
  panelBox(ctx, width - 104, y + h + 8, 86, 54, 10);
  label(ctx, 'V/S', vx, vy - 17, 11, BRASS);
  const climb = clamp(plane.vspeed, -12, 12);
  label(ctx, `${climb >= 0 ? '+' : ''}${Math.round(climb * 197)}`, vx, vy + 4, 17,
    climb < -5 ? RED : climb > 0.5 ? GREEN : CREAM);
}

// Artificial horizon: sky/ground ball that rolls and pitches with the plane.
export function drawArtificialHorizon(ctx, cx, cy, radius, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * radius * 1.5;
  const skyGrad = ctx.createLinearGradient(0, -radius, 0, pitchPx);
  skyGrad.addColorStop(0, '#7fb2d9');
  skyGrad.addColorStop(1, '#cfe6f2');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-radius * 1.6, -radius * 1.6, radius * 3.2, radius * 1.6 + pitchPx);
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(-radius * 1.6, pitchPx, radius * 3.2, radius * 1.6);
  ctx.fillStyle = '#fff6e0';
  ctx.fillRect(-radius * 1.6, pitchPx - 1.4, radius * 3.2, 2.8);
  // Pitch ladder.
  ctx.strokeStyle = 'rgba(255,246,224,0.85)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = pitchPx - deg * radius * 0.026;
    const lw = radius * (Math.abs(deg) === 10 ? 0.34 : 0.22);
    ctx.beginPath();
    ctx.moveTo(-lw, ly);
    ctx.lineTo(lw, ly);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.62, cy);
  ctx.lineTo(cx - radius * 0.2, cy);
  ctx.lineTo(cx - radius * 0.2, cy + radius * 0.14);
  ctx.moveTo(cx + radius * 0.62, cy);
  ctx.lineTo(cx + radius * 0.2, cy);
  ctx.lineTo(cx + radius * 0.2, cy + radius * 0.14);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  // Bank pointer at the top.
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(cx - 6, cy - radius - 2);
  ctx.lineTo(cx + 6, cy - radius - 2);
  ctx.lineTo(cx, cy - radius + 8);
  ctx.closePath();
  ctx.fill();
}

// Round gauge with a needle, coloured arc and digital value.
export function drawGauge(ctx, cx, cy, radius, frac, title, valueText, colour) {
  ctx.fillStyle = '#171326';
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  ctx.strokeStyle = 'rgba(246,234,210,0.3)';
  ctx.lineWidth = radius * 0.13;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.8, start, start + sweep);
  ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.8, start, start + sweep * clamp(frac, 0, 1));
  ctx.stroke();
  const angle = start + sweep * clamp(frac, 0, 1);
  ctx.strokeStyle = '#fff6e0';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(angle) * radius * 0.68, cy + Math.sin(angle) * radius * 0.68);
  ctx.stroke();
  ctx.fillStyle = BRASS;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, title, cx, cy + radius * 0.48, Math.max(10, radius * 0.3), BRASS);
  label(ctx, valueText, cx, cy - radius * 0.42, Math.max(11, radius * 0.36), '#fff6e0');
}

// Bottom instrument panel: horizon, gauges, throttle quadrant, flap lamps.
export function drawInstrumentPanel(ctx, plane, width, height, big = false) {
  const panelH = big ? Math.min(306, height * 0.4) : 132;
  const y = height - panelH;
  const grad = ctx.createLinearGradient(0, y, 0, height);
  grad.addColorStop(0, 'rgba(38,30,48,0.92)');
  grad.addColorStop(1, 'rgba(18,14,28,0.97)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y, width, panelH);
  ctx.fillStyle = BRASS;
  ctx.fillRect(0, y, width, 2.4);
  // Rivets along the coaming.
  ctx.fillStyle = 'rgba(217,168,92,0.6)';
  for (let x = 26; x < width; x += 64) {
    ctx.beginPath();
    ctx.arc(x, y + 11, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const cy = y + panelH / 2 + 6;
  const horizonR = big ? panelH * 0.36 : 52;
  drawArtificialHorizon(ctx, width / 2, cy, horizonR, plane);
  const gaugeR = big ? panelH * 0.27 : 40;
  const spread = big ? width * 0.27 : 168;
  drawGauge(ctx, width / 2 - spread, cy, gaugeR, plane.throttle, 'THR',
    `${Math.round(plane.throttle * 100)}%`, AMBER);
  drawGauge(ctx, width / 2 - spread * 0.52, cy, gaugeR * 0.82, plane.fuel / 100, 'FUEL',
    `${Math.round(plane.fuel)}`, plane.fuel < 22 ? RED : GREEN);
  drawGauge(ctx, width / 2 + spread * 0.52, cy, gaugeR * 0.82, plane.hull / 100, 'HULL',
    `${Math.round(plane.hull)}`, plane.hull < 35 ? RED : '#7fc4e8');
  drawGauge(ctx, width / 2 + spread, cy, gaugeR, clamp(plane.speed / 100, 0, 1), 'IAS',
    `${Math.round(plane.speed * 1.944)}`, '#ffd9a0');
  // Flap and brake lamps.
  const lampY = y + 26;
  label(ctx, 'FLAPS', width / 2 - spread - 66, lampY, 11, BRASS, 'right');
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = plane.flaps > i ? GREEN : 'rgba(246,234,210,0.22)';
    ctx.beginPath();
    ctx.arc(width / 2 - spread - 52 + i * 17, lampY, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  label(ctx, 'BRAKE', width / 2 + spread + 66, lampY, 11, BRASS, 'left');
  ctx.fillStyle = plane.brake ? RED : 'rgba(246,234,210,0.22)';
  ctx.beginPath();
  ctx.arc(width / 2 + spread + 52, lampY, 5.5, 0, Math.PI * 2);
  ctx.fill();
  if (big) {
    label(ctx, 'AMBER MERIDIAN · DAWN COURIER', width / 2, y + 30, 15, BRASS);
  }
}

// Valley minimap: river, runway, village, rings, objective, own ship.
export function drawMinimap(ctx, plane, state, width, height) {
  const size = 162, x = width - size - 18, y = 14;
  panelBox(ctx, x, y, size, size, 12);
  const scale = size / 4600;
  const toMap = (wx, wz) => [x + size / 2 + (wx - 500) * scale, y + size / 2 + (wz + 900) * scale];
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10);
  ctx.clip();
  ctx.fillStyle = '#33402e';
  ctx.fillRect(x, y, size, size);
  // River.
  ctx.strokeStyle = '#5f9ec4';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let z = -3200; z <= 1400; z += 160) {
    const [mx, my] = toMap(riverCenterX(z), z);
    if (z === -3200) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.stroke();
  // Village.
  const [vx, vy] = toMap(VILLAGE.x, VILLAGE.z);
  ctx.fillStyle = '#e0b184';
  ctx.beginPath();
  ctx.arc(vx, vy, 9, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, 'Amberwick', vx, vy - 16, 10, CREAM);
  // Runway.
  const [rx, ry] = toMap(RUNWAY.x, RUNWAY.z);
  ctx.fillStyle = '#f6ead2';
  ctx.fillRect(rx - 2.4, ry - 12, 4.8, 24);
  label(ctx, 'HOME', rx + 20, ry, 9, CREAM);
  // Rings not yet threaded.
  if (MISSION_DEFS[state.index]?.id === 'rings') {
    RINGS.forEach((ring, i) => {
      if (i < state.ringIndex) return;
      const [mx, my] = toMap(ring.x, ring.z);
      ctx.strokeStyle = i === state.ringIndex ? AMBER : 'rgba(255,200,130,0.55)';
      ctx.lineWidth = i === state.ringIndex ? 2.6 : 1.6;
      ctx.beginPath();
      ctx.arc(mx, my, i === state.ringIndex ? 7 : 5, 0, Math.PI * 2);
      ctx.stroke();
    });
  }
  // Objective pulse.
  const obj = objectiveReadout(state, plane);
  const [ox, oy] = toMap(obj.x, obj.z);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox, oy, 11 + Math.sin(performance.now() / 240) * 2.4, 0, Math.PI * 2);
  ctx.stroke();
  // Own ship, pointing along heading.
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(clamp(px, x + 10, x + size - 10), clamp(py, y + 10, y + size - 10));
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff6e0';
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.4);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
  label(ctx, 'VALLEY', x + 34, y + size - 12, 10, BRASS);
}

// Mission banner top-left: job, brief, objective distance, score, clock.
export function drawMissionBanner(ctx, plane, state, time) {
  const def = MISSION_DEFS[state.index];
  const w = 352;
  panelBox(ctx, 18, 14, w, 104, 12);
  if (def) {
    label(ctx, def.name.toUpperCase(), 34, 36, 16, AMBER, 'left');
    ctx.fillStyle = CREAM;
    ctx.font = '13.5px Georgia, serif';
    ctx.textAlign = 'left';
    wrapText(ctx, def.brief, 34, 58, w - 32, 17, 2);
    const obj = objectiveReadout(state, plane);
    label(ctx, `${obj.arrow} ${obj.label} · ${obj.dist} m`, 34, 102, 15, '#fff6e0', 'left');
  } else {
    label(ctx, 'SORTIE COMPLETE', 34, 40, 17, GREEN, 'left');
    label(ctx, 'The valley thanks its courier.', 34, 66, 14, CREAM, 'left');
  }
  const mins = Math.floor(state.elapsed / 60);
  const secs = Math.floor(state.elapsed % 60);
  panelBox(ctx, 18, 128, 196, 42, 10);
  label(ctx, `SCORE ${Math.round(state.score)}`, 32, 149, 17, '#fff6e0', 'left');
  label(ctx, `${mins}:${String(secs).padStart(2, '0')}`, 200, 149, 15, BRASS, 'right');
  // Transient message under the banner.
  if (state.message && time < state.messageUntil) {
    const tw = ctx.measureText(state.message).width;
    void tw;
    panelBox(ctx, 18, 180, Math.min(430, 40 + state.message.length * 8.4), 40, 10);
    label(ctx, state.message, 34, 200, 16, GREEN, 'left');
  }
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else line = trial;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

// Warning lamps: stall, low fuel, gear-down landing checklist hints.
export function drawWarnings(ctx, plane, width, height, time) {
  const warnings = [];
  if (plane.stalled) warnings.push({ text: '⚠ STALL — nose down, add power', colour: RED });
  else if (plane.speed < STALL_SPEED + 7 && !plane.onGround) warnings.push({ text: 'Slow — watch your speed', colour: AMBER });
  if (plane.fuel <= 0) warnings.push({ text: '⚠ FUEL EMPTY — glide her home', colour: RED });
  else if (plane.fuel < 20) warnings.push({ text: 'Low fuel', colour: AMBER });
  if (plane.hull < 35) warnings.push({ text: 'Hull badly bent — land gently', colour: AMBER });
  warnings.slice(0, 2).forEach((warning, i) => {
    const flash = warning.colour === RED && Math.floor(time * 2.4) % 2 === 0;
    const w = 380, x = width / 2 - w / 2, y = height - 132 - 108 + i * 46;
    ctx.fillStyle = flash ? 'rgba(120,24,16,0.9)' : PANEL;
    ctx.strokeStyle = warning.colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, 40, 10);
    ctx.fill();
    ctx.stroke();
    label(ctx, warning.text, width / 2, y + 20, 17, flash ? '#ffe9e2' : warning.colour);
  });
}

// Controls strip along the panel's top edge, small but legible.
export function drawControlsHint(ctx, width, height) {
  label(ctx, 'W/S throttle · ←→ roll · ↑↓ pitch · mouse steers · F flaps · B brake · SPACE drop · P pause · H help · M mute',
    width / 2, height - 146, 13.5, 'rgba(246,234,210,0.92)');
}

// ---- Full-screen overlays -------------------------------------------------

function overlayBackdrop(ctx, width, height, alpha = 0.55) {
  ctx.fillStyle = `rgba(18,12,30,${alpha})`;
  ctx.fillRect(0, 0, width, height);
}

export function drawTitle(ctx, width, height, time) {
  overlayBackdrop(ctx, width, height, 0.34);
  const cx = width / 2;
  label(ctx, 'AMBER MERIDIAN', cx, height * 0.2, 64, '#fff3d6');
  label(ctx, '— dawn courier flight —', cx, height * 0.2 + 48, 24, AMBER);
  const lines = [
    'Three jobs before breakfast: thread the amber rings over the river,',
    'drop the mail crate on Amberwick green, then bring her home to the strip.',
    'Mind your fuel, your hull and the stall — the valley is kind, physics is not.',
  ];
  lines.forEach((line, i) => label(ctx, line, cx, height * 0.36 + i * 30, 19, CREAM));
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.4);
  ctx.globalAlpha = pulse;
  panelBox(ctx, cx - 210, height * 0.55, 420, 58, 14);
  label(ctx, 'Press ENTER or click to fly', cx, height * 0.55 + 29, 24, '#fff6e0');
  ctx.globalAlpha = 1;
  label(ctx, 'W/S throttle · arrows / A,D fly · mouse steers · F flaps · B brake · SPACE drop crate',
    cx, height * 0.55 + 96, 16, 'rgba(246,234,210,0.9)');
}

export function drawHelp(ctx, width, height) {
  overlayBackdrop(ctx, width, height, 0.72);
  const w = Math.min(680, width * 0.8), x = width / 2 - w / 2, y = height * 0.13;
  panelBox(ctx, x, y, w, height * 0.68, 16);
  label(ctx, 'FLYING THE COURIER', width / 2, y + 44, 30, AMBER);
  const rows = [
    ['W / S or Shift / Ctrl', 'throttle up / down'],
    ['← → or A / D', 'roll into the turn'],
    ['↑ ↓', 'pitch (down arrow climbs, like a real stick — or use mouse)'],
    ['Mouse', 'move to steer; click drops the crate too'],
    ['F', 'flaps: slower stall, more drag — for landing'],
    ['B (hold)', 'air brake'],
    ['SPACE', 'drop the mail crate (mission 2)'],
    ['1 / 2 / 3', 'jump to a mission (score resets for that job)'],
    ['P / H / M / R', 'pause · help · mute · restart sortie'],
    ['', ''],
    ['Stall', 'below ~50 kt the wing lets go: nose down, power on'],
    ['Landing', 'slow, wings level, sink under control, on the strip'],
    ['Fuel & hull', 'both end the sortie — fly like you mean to arrive'],
  ];
  rows.forEach(([key, what], i) => {
    label(ctx, key, x + 44, y + 96 + i * 34, 16.5, '#fff6e0', 'left');
    label(ctx, what, x + 300, y + 96 + i * 34, 16, CREAM, 'left');
  });
  label(ctx, 'Press H or ENTER to return to the sky', width / 2, y + height * 0.68 - 34, 17, AMBER);
}

export function drawPause(ctx, width, height) {
  overlayBackdrop(ctx, width, height, 0.5);
  label(ctx, 'PAUSED', width / 2, height * 0.42, 52, '#fff3d6');
  label(ctx, 'The dawn waits. Press P to fly on.', width / 2, height * 0.42 + 52, 20, CREAM);
}

export function drawSortieReport(ctx, width, height, state, plane, crashed) {
  overlayBackdrop(ctx, width, height, 0.62);
  const w = Math.min(620, width * 0.82), x = width / 2 - w / 2, y = height * 0.16;
  panelBox(ctx, x, y, w, 420, 16);
  label(ctx, crashed ? 'DOWN IN THE FIELDS' : 'SORTIE REPORT', width / 2, y + 48, 36,
    crashed ? RED : '#fff3d6');
  label(ctx, crashed
    ? 'The courier is bent but the pilot walks away. The valley forgives.'
    : 'Mail delivered, rings threaded, aeroplane home for breakfast.',
    width / 2, y + 92, 17, CREAM);
  const rows = [
    ['Rings threaded', `${state.ringsHit} of ${RINGS.length} (${state.centreHits} dead centre)`],
    ['Mail crate', state.crateDistance === null ? 'never dropped' : `${state.crateDistance} m from the green · +${state.crateScore}`],
    ['Landing', state.landed ? `on the strip · +${state.landingScore}` : 'not completed'],
    ['Fuel remaining', `${Math.round(plane.fuel)}%`],
    ['Hull', `${Math.round(plane.hull)}%`],
    ['Time aloft', `${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}`],
  ];
  rows.forEach(([key, value], i) => {
    label(ctx, key, x + 56, y + 142 + i * 36, 18, BRASS, 'left');
    label(ctx, value, x + w - 56, y + 142 + i * 36, 18, '#fff6e0', 'right');
  });
  label(ctx, `FINAL SCORE  ${Math.round(state.score)}`, width / 2, y + 142 + rows.length * 36 + 16, 28, AMBER);
  label(ctx, 'Press R or ENTER to fly the dawn run again', width / 2, y + 392, 17, CREAM);
}
