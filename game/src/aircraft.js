// aircraft.js — drawing the courier aeroplane in chase view: a high-wing
// taildragger in cream and amber, banking and pitching with the flight
// model, propeller blurred, nav lights blinking, exhaust shimmering.

import { clamp } from './flight-model.js';

// Draw centred at (cx, cy); size is wingspan in pixels. roll/pitch in radians.
export function drawAircraft(ctx, cx, cy, size, plane, time) {
  const s = size / 340; // design units -> pixels
  ctx.save();
  ctx.translate(cx, cy + Math.sin(time * 2.1) * 2.2 * s);
  ctx.rotate(plane.roll * 0.88); // bank right = clockwise from behind
  ctx.scale(1, 1 - Math.abs(Math.sin(plane.pitch)) * 0.12);
  ctx.translate(0, Math.sin(plane.pitch) * 26 * s);

  const cream = '#f3e5c8', amber = '#d97e2b', deepAmber = '#b45f1c';
  drawWing(ctx, s, cream, amber, plane);
  drawTail(ctx, s, cream, amber, plane);
  drawFuselage(ctx, s, cream, amber, deepAmber);
  drawCockpit(ctx, s, time);
  drawPropeller(ctx, s, plane);
  drawGear(ctx, s, plane);
  drawNavLights(ctx, s, time);
  ctx.restore();
}

// The big high wing, slightly dihedral, amber tips, ailerons deflecting.
function drawWing(ctx, s, cream, amber, plane) {
  const span = 172 * s, chord = 34 * s, y = -34 * s;
  const dihedral = 13 * s;
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, y - chord, 0, y + chord);
    grad.addColorStop(0, '#fff6e0');
    grad.addColorStop(0.55, cream);
    grad.addColorStop(1, '#d9c49c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 16 * s, y - chord * 0.52);
    ctx.lineTo(side * span, y - dihedral - chord * 0.34);
    ctx.quadraticCurveTo(side * (span + 9 * s), y - dihedral, side * span, y - dihedral + chord * 0.4);
    ctx.lineTo(side * 18 * s, y + chord * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(122,84,40,0.55)';
    ctx.lineWidth = 1.4 * s;
    ctx.stroke();
    // Amber tip band.
    ctx.fillStyle = amber;
    ctx.beginPath();
    ctx.moveTo(side * span * 0.82, y - dihedral * 0.82 - chord * 0.38);
    ctx.lineTo(side * span, y - dihedral - chord * 0.34);
    ctx.quadraticCurveTo(side * (span + 9 * s), y - dihedral, side * span, y - dihedral + chord * 0.4);
    ctx.lineTo(side * span * 0.82, y - dihedral * 0.82 + chord * 0.44);
    ctx.closePath();
    ctx.fill();
    // Rib stitching lines.
    ctx.strokeStyle = 'rgba(150,116,70,0.35)';
    ctx.lineWidth = 1 * s;
    for (let i = 1; i <= 5; i++) {
      const rx = side * (30 + i * 24) * s;
      const ry = y - dihedral * (Math.abs(rx) / span);
      ctx.beginPath();
      ctx.moveTo(rx, ry - chord * 0.42);
      ctx.lineTo(rx, ry + chord * 0.5);
      ctx.stroke();
    }
    // Aileron, hinged down on the side the pilot is rolling toward.
    const deflect = clamp(-side * plane.roll, -0.6, 0.6) * 12 * s;
    ctx.fillStyle = '#e8d6ae';
    ctx.beginPath();
    ctx.moveTo(side * span * 0.55, y + chord * 0.46);
    ctx.lineTo(side * span * 0.8, y - dihedral * 0.8 + chord * 0.42);
    ctx.lineTo(side * span * 0.8, y - dihedral * 0.8 + chord * 0.42 + 8 * s + deflect);
    ctx.lineTo(side * span * 0.55, y + chord * 0.46 + 8 * s + deflect);
    ctx.closePath();
    ctx.fill();
    // Wing strut down to the fuselage.
    ctx.strokeStyle = '#8a6a42';
    ctx.lineWidth = 3.4 * s;
    ctx.beginPath();
    ctx.moveTo(side * span * 0.52, y + chord * 0.3);
    ctx.lineTo(side * 17 * s, 34 * s);
    ctx.stroke();
  }
}

// Tailplane and fin at the back, rudder kicked with the turn.
function drawTail(ctx, s, cream, amber, plane) {
  const y = 52 * s, span = 66 * s;
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.moveTo(-span, y - 8 * s);
  ctx.quadraticCurveTo(0, y - 17 * s, span, y - 8 * s);
  ctx.lineTo(span * 0.94, y + 9 * s);
  ctx.quadraticCurveTo(0, y + 15 * s, -span * 0.94, y + 9 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(122,84,40,0.5)';
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  ctx.fillStyle = amber;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * span * 0.78, y - 7 * s);
    ctx.lineTo(side * span, y - 8 * s);
    ctx.lineTo(side * span * 0.94, y + 9 * s);
    ctx.lineTo(side * span * 0.78, y + 8 * s);
    ctx.closePath();
    ctx.fill();
  }
  // Fin rising behind the fuselage, registration stripe.
  ctx.fillStyle = amber;
  ctx.beginPath();
  ctx.moveTo(-7 * s, y + 4 * s);
  ctx.quadraticCurveTo(-4 * s, y - 44 * s, 3 * s, y - 50 * s);
  ctx.quadraticCurveTo(11 * s, y - 30 * s, 9 * s, y + 6 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff2d8';
  ctx.font = `bold ${Math.round(11 * s)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('AM', 1 * s, y - 26 * s);
  // Rudder deflection shadow.
  ctx.fillStyle = 'rgba(90,55,20,0.35)';
  const kick = clamp(plane.roll, -0.7, 0.7) * 10 * s;
  ctx.beginPath();
  ctx.moveTo(9 * s, y - 30 * s);
  ctx.lineTo((13 * s) + kick, y - 26 * s);
  ctx.lineTo((12 * s) + kick, y + 4 * s);
  ctx.lineTo(9 * s, y + 6 * s);
  ctx.closePath();
  ctx.fill();
}

// Rounded fuselage seen from behind-above, amber cheatline, panel seams.
function drawFuselage(ctx, s, cream, amber, deepAmber) {
  const grad = ctx.createLinearGradient(-34 * s, 0, 34 * s, 0);
  grad.addColorStop(0, '#c9ad7e');
  grad.addColorStop(0.32, '#f7ecd2');
  grad.addColorStop(0.55, cream);
  grad.addColorStop(1, '#bfa071');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -66 * s);                       // engine cowling top
  ctx.bezierCurveTo(30 * s, -64 * s, 36 * s, -34 * s, 33 * s, -2 * s);
  ctx.bezierCurveTo(30 * s, 34 * s, 17 * s, 58 * s, 6 * s, 66 * s);
  ctx.lineTo(-6 * s, 66 * s);
  ctx.bezierCurveTo(-17 * s, 58 * s, -30 * s, 34 * s, -33 * s, -2 * s);
  ctx.bezierCurveTo(-36 * s, -34 * s, -30 * s, -64 * s, 0, -66 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,76,38,0.6)';
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();
  // Amber cheatline sweeping to the tail.
  ctx.fillStyle = amber;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 33 * s, -14 * s);
    ctx.bezierCurveTo(side * 32 * s, 18 * s, side * 20 * s, 46 * s, side * 7 * s, 62 * s);
    ctx.lineTo(side * 5 * s, 50 * s);
    ctx.bezierCurveTo(side * 16 * s, 34 * s, side * 26 * s, 8 * s, side * 27 * s, -16 * s);
    ctx.closePath();
    ctx.fill();
  }
  // Cowling vents and exhaust stubs.
  ctx.fillStyle = deepAmber;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(side * (20 + i * 4) * s - 1.4 * s, (-52 + i * 2) * s, 2.8 * s, 13 * s);
    }
    ctx.fillStyle = '#6e5a48';
    ctx.beginPath();
    ctx.ellipse(side * 30 * s, -26 * s, 4.5 * s, 7 * s, side * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = deepAmber;
  }
  // Cargo hatch outline behind the cabin: the courier's bread and butter.
  ctx.strokeStyle = 'rgba(122,84,40,0.55)';
  ctx.lineWidth = 1.3 * s;
  ctx.beginPath();
  ctx.roundRect(-19 * s, 18 * s, 38 * s, 30 * s, 7 * s);
  ctx.stroke();
  ctx.fillStyle = 'rgba(122,84,40,0.8)';
  ctx.beginPath();
  ctx.arc(0, 33 * s, 2.6 * s, 0, Math.PI * 2);
  ctx.fill();
}

// Glasshouse with dawn glint and the pilot's silhouette inside.
function drawCockpit(ctx, s, time) {
  const grad = ctx.createLinearGradient(0, -58 * s, 0, -8 * s);
  grad.addColorStop(0, '#bfe0ea');
  grad.addColorStop(0.45, '#5f87a0');
  grad.addColorStop(1, '#33566e');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-21 * s, -12 * s);
  ctx.bezierCurveTo(-23 * s, -44 * s, -12 * s, -58 * s, 0, -58 * s);
  ctx.bezierCurveTo(12 * s, -58 * s, 23 * s, -44 * s, 21 * s, -12 * s);
  ctx.quadraticCurveTo(0, -4 * s, -21 * s, -12 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7a5a34';
  ctx.lineWidth = 2.2 * s;
  ctx.stroke();
  // Pilot: head, shoulders, scarf trailing in the slipstream.
  ctx.fillStyle = '#3a2c22';
  ctx.beginPath();
  ctx.arc(0, -34 * s, 8.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -16 * s, 13 * s, 8 * s, 0, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = '#c94f38';
  ctx.lineWidth = 3.6 * s;
  ctx.beginPath();
  ctx.moveTo(4 * s, -28 * s);
  ctx.quadraticCurveTo(16 * s, -22 * s + Math.sin(time * 7) * 2 * s, 24 * s, -14 * s + Math.sin(time * 9 + 1) * 3 * s);
  ctx.stroke();
  // Window frames.
  ctx.strokeStyle = 'rgba(70,50,30,0.85)';
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(0, -58 * s);
  ctx.lineTo(0, -8 * s);
  ctx.moveTo(-21 * s, -30 * s);
  ctx.quadraticCurveTo(0, -24 * s, 21 * s, -30 * s);
  ctx.stroke();
  // Sun glint sweeping the glass.
  const glint = ctx.createLinearGradient(-20 * s, -56 * s, 14 * s, -10 * s);
  glint.addColorStop(0, 'rgba(255,240,200,0)');
  glint.addColorStop(0.5, 'rgba(255,240,200,0.55)');
  glint.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = glint;
  ctx.beginPath();
  ctx.moveTo(-21 * s, -12 * s);
  ctx.bezierCurveTo(-23 * s, -44 * s, -12 * s, -58 * s, 0, -58 * s);
  ctx.bezierCurveTo(12 * s, -58 * s, 23 * s, -44 * s, 21 * s, -12 * s);
  ctx.quadraticCurveTo(0, -4 * s, -21 * s, -12 * s);
  ctx.closePath();
  ctx.fill();
}

// Two-blade prop: translucent disc plus blades when turning slowly.
function drawPropeller(ctx, s, plane) {
  const cy = -68 * s, radius = 50 * s;
  const disc = ctx.createRadialGradient(0, cy, 6 * s, 0, cy, radius);
  disc.addColorStop(0, 'rgba(60,48,40,0.05)');
  disc.addColorStop(0.8, 'rgba(60,48,40,0.16)');
  disc.addColorStop(1, 'rgba(60,48,40,0.34)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.ellipse(0, cy, radius, radius * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,226,170,0.5)';
  ctx.lineWidth = 2 * s;
  ctx.beginPath();
  ctx.ellipse(0, cy, radius, radius * 0.94, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Blades, faint at speed, solid when the engine idles.
  const alpha = clamp(1.15 - plane.throttle * 1.15, 0.14, 0.9);
  ctx.save();
  ctx.translate(0, cy);
  ctx.rotate(plane.propPhase);
  ctx.fillStyle = `rgba(74,52,34,${alpha})`;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-4.5 * s, side * 8 * s);
    ctx.quadraticCurveTo(-6 * s, side * radius * 0.8, 0, side * radius);
    ctx.quadraticCurveTo(6 * s, side * radius * 0.8, 4.5 * s, side * 8 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(217,126,43,${alpha})`;
    ctx.fillRect(-4 * s, side * radius * 0.86 - (side > 0 ? 0 : 8 * s), 8 * s, 8 * s);
    ctx.fillStyle = `rgba(74,52,34,${alpha})`;
  }
  ctx.restore();
  // Spinner.
  ctx.fillStyle = '#d97e2b';
  ctx.beginPath();
  ctx.arc(0, cy, 8 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,240,210,0.8)';
  ctx.beginPath();
  ctx.arc(-2.5 * s, cy - 2.5 * s, 2.6 * s, 0, Math.PI * 2);
  ctx.fill();
}

// Fixed gear with wheel spats; tucks visually when climbing fast.
function drawGear(ctx, s, plane) {
  const drop = clamp(1.25 - plane.speed / 90, 0.45, 1);
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#7a6248';
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.moveTo(side * 14 * s, 26 * s);
    ctx.lineTo(side * 34 * s, (52 + 16 * drop) * s);
    ctx.stroke();
    ctx.fillStyle = '#d97e2b';
    ctx.beginPath();
    ctx.ellipse(side * 36 * s, (58 + 16 * drop) * s, 9 * s, 15 * s, side * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2e2a26';
    ctx.beginPath();
    ctx.ellipse(side * 36 * s, (66 + 16 * drop) * s, 6.5 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tailwheel.
  ctx.fillStyle = '#2e2a26';
  ctx.beginPath();
  ctx.arc(0, 72 * s, 4.5 * s, 0, Math.PI * 2);
  ctx.fill();
}

// Red port, green starboard, white tail strobe.
function drawNavLights(ctx, s, time) {
  const blink = (time % 1.4) < 0.12;
  const lights = [
    { x: -181 * s, y: -47 * s, colour: '#ff4a3c', on: true },
    { x: 181 * s, y: -47 * s, colour: '#3ce07a', on: true },
    { x: 0, y: 68 * s, colour: '#ffffff', on: blink },
  ];
  for (const light of lights) {
    if (!light.on) continue;
    const glow = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, 15 * s);
    glow.addColorStop(0, light.colour);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(light.x, light.y, 15 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Soft shadow blob on the fields below, shrinking as you climb.
export function drawAircraftShadow(ctx, cam, plane) {
  const p = cam.project(plane.x + plane.alt * 0.35, 0, plane.z + plane.alt * 0.2);
  if (!p) return;
  const w = clamp(46 * p.scale, 8, 190);
  const alpha = clamp(0.42 - plane.alt / 900, 0.05, 0.4);
  ctx.fillStyle = `rgba(40,34,30,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w * 0.16, -plane.roll * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w * 0.18, w * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
}
