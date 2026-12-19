// main.js — Amber Meridian, a dawn courier flight game. Owns the game
// loop, keyboard and mouse input, the title/pause/help/report states and
// the deterministic ?shot=1..4 scenes used for screenshots. The flying,
// terrain, aircraft, missions, HUD and sound live in their own modules.

import { createAircraft, stepFlight, clamp } from './flight-model.js';
import {
  makeCamera, drawSky, drawGround, drawRunway, drawVillage, drawTrees, villageHouses,
} from './terrain.js';
import { drawAircraft, drawAircraftShadow } from './aircraft.js';
import {
  createMissionState, stepMissions, dropCrate, drawRings, drawCargoTarget, RINGS,
} from './missions.js';
import {
  drawCompassTape, drawSpeedAltTapes, drawInstrumentPanel, drawMinimap,
  drawMissionBanner, drawWarnings, drawControlsHint,
  drawTitle, drawHelp, drawPause, drawSortieReport,
} from './hud.js';
import { CourierAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const houses = villageHouses();
const audio = new CourierAudio();

let width = 1280, height = 800;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---- Game state -----------------------------------------------------------
let plane = createAircraft();
let missions = createMissionState();
let mode = 'title';           // title | flying | paused | help | report
let crashed = false;
let cockpitView = false;      // C toggles the instrument close view
let simTime = 0;
let lastStallHorn = -10;

function resetSortie() {
  plane = createAircraft();
  missions = createMissionState();
  crashed = false;
  simTime = 0;
}

function jumpToMission(index) {
  resetSortie();
  missions.index = index;
  if (index === 1) {           // start upwind of Amberwick
    plane.x = 620; plane.z = -980; plane.alt = 230; plane.heading = 0.72;
  } else if (index === 2) {    // start on a long final approach
    plane.x = 260; plane.z = 1250; plane.alt = 210; plane.heading = -0.22;
    plane.speed = 46; plane.throttle = 0.42;
  }
  mode = 'flying';
}

// ---- Input ----------------------------------------------------------------
const keys = new Set();
const mouse = { x: 0.5, y: 0.5, active: false, lastMove: -10 };

window.addEventListener('keydown', (event) => {
  audio.ensureStarted();
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (event.repeat) { keys.add(key); return; }
  keys.add(key);

  if (mode === 'title' && (key === 'enter' || key === ' ')) { resetSortie(); mode = 'flying'; return; }
  if (mode === 'report' && (key === 'r' || key === 'enter')) { resetSortie(); mode = 'flying'; return; }
  if (key === 'h') { mode = mode === 'help' ? 'flying' : 'help'; return; }
  if (mode === 'help' && key === 'enter') { mode = 'flying'; return; }
  if (key === 'p' || key === 'escape') {
    if (mode === 'flying') mode = 'paused';
    else if (mode === 'paused') mode = 'flying';
    return;
  }
  if (key === 'm') { audio.toggleMute(); return; }
  if (key === 'c') { cockpitView = !cockpitView; return; }
  if (key === 'r' && mode === 'flying') { resetSortie(); return; }
  if (key === '1' || key === '2' || key === '3') { jumpToMission(Number(key) - 1); return; }
  if (key === 'f') plane.flaps = (plane.flaps + 1) % 3;
  if (key === ' ') tryDropCrate();
});

window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
canvas.addEventListener('mousemove', (event) => {
  mouse.x = event.clientX / Math.max(1, width);
  mouse.y = event.clientY / Math.max(1, height);
  mouse.active = true;
  mouse.lastMove = simTime;
});
canvas.addEventListener('mousedown', () => {
  audio.ensureStarted();
  if (mode === 'title') { resetSortie(); mode = 'flying'; return; }
  if (mode === 'flying') tryDropCrate();
});

function tryDropCrate() {
  if (dropCrate(missions, plane, simTime)) audio.chime(false);
}

function readInput(dt) {
  const input = { pitch: 0, roll: 0, throttleDelta: 0, flapsDelta: 0, brake: false };
  // Throttle: W/S, or Shift/Ctrl as a quadrant.
  if (keys.has('w') || keys.has('shift')) input.throttleDelta += 1;
  if (keys.has('s') || keys.has('control')) input.throttleDelta -= 1;
  // Roll: arrows or A/D.
  if (keys.has('arrowleft') || keys.has('a')) input.roll -= 1;
  if (keys.has('arrowright') || keys.has('d')) input.roll += 1;
  // Pitch like a stick: pull (down arrow) to climb, push to descend.
  if (keys.has('arrowdown')) input.pitch += 1;
  if (keys.has('arrowup')) input.pitch -= 1;
  input.brake = keys.has('b');
  // Mouse steering blends in when the pilot has moved it recently:
  // right of centre banks right, above centre climbs.
  if (mouse.active && simTime - mouse.lastMove < 4 && input.roll === 0 && input.pitch === 0) {
    input.roll = clamp((mouse.x - 0.5) * 2.6, -1, 1);
    if (Math.abs(input.roll) < 0.08) input.roll = 0;
    input.pitch = clamp((0.5 - mouse.y) * 2.2, -1, 1);
    if (Math.abs(input.pitch) < 0.08) input.pitch = 0;
  }
  void dt;
  return input;
}

// ---- Simulation -----------------------------------------------------------
function simulate(dt) {
  simTime += dt;
  const input = mode === 'title'
    ? { pitch: 0.12, roll: Math.sin(simTime * 0.24) * 0.5, throttleDelta: 0, flapsDelta: 0, brake: false }
    : readInput(dt);
  if (mode === 'title') plane.throttle = 0.66;
  const flightEvents = stepFlight(plane, input, dt, simTime);
  const missionEvents = mode === 'flying'
    ? stepMissions(missions, plane, dt, simTime, flightEvents)
    : [];

  for (const event of [...flightEvents, ...missionEvents]) {
    if (event === 'ring') audio.chime(false);
    else if (event === 'ring-centre' || event === 'mission-done' || event === 'crate-landed') audio.chime(true);
    else if (event === 'landed') audio.thud(false);
    else if (event === 'hard-contact') audio.thud(true);
    else if (event === 'sortie-complete') { audio.chime(true); mode = 'report'; }
    else if (event === 'crashed') { audio.thud(true); crashed = true; mode = 'report'; }
  }
  if (plane.stalled && simTime - lastStallHorn > 1.1) {
    audio.stallHorn();
    lastStallHorn = simTime;
  }
  if (mode === 'flying' && plane.fuel <= 0 && plane.onGround && plane.speed < 12) {
    mode = 'report'; // glided to a stop with dry tanks
  }
  audio.update(plane);
  statusLine.textContent =
    `Altitude ${Math.round(plane.alt)} metres, speed ${Math.round(plane.speed * 1.944)} knots, score ${Math.round(missions.score)}`;
}

// ---- Rendering ------------------------------------------------------------
function render() {
  const cam = makeCamera(plane, width, height);
  const shakeX = plane.shake > 0 ? Math.sin(simTime * 61) * plane.shake * 7 : 0;
  const shakeY = plane.shake > 0 ? Math.cos(simTime * 53) * plane.shake * 5 : 0;

  // The world rolls against the bank; the HUD stays level.
  ctx.save();
  ctx.translate(width / 2 + shakeX, height * 0.52 + shakeY);
  ctx.rotate(-plane.roll * 0.52);
  ctx.translate(-width / 2, -height * 0.52);
  // Overscan so rotated corners never show the page background.
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(1.22, 1.22);
  ctx.translate(-width / 2, -height / 2);
  drawSky(ctx, plane, cam, width, height, simTime);
  drawGround(ctx, plane, cam, width, height);
  drawCargoTarget(ctx, cam, missions, simTime);
  drawRunway(ctx, cam, simTime);
  drawVillage(ctx, cam, houses);
  drawTrees(ctx, plane, cam);
  drawRings(ctx, cam, missions, simTime);
  drawAircraftShadow(ctx, cam, plane);
  ctx.restore();
  ctx.restore();

  if (cockpitView) {
    drawWindscreenFrame(ctx, width, height);
  } else {
    const span = clamp(width * 0.34, 300, 470);
    drawAircraft(ctx, width / 2, height * 0.66, span, plane, simTime);
  }

  drawCompassTape(ctx, plane, missions, width);
  drawSpeedAltTapes(ctx, plane, width, height);
  drawMissionBanner(ctx, plane, missions, simTime);
  drawMinimap(ctx, plane, missions, width, height);
  drawWarnings(ctx, plane, width, height, simTime);
  if (!cockpitView) drawControlsHint(ctx, width, height);
  drawInstrumentPanel(ctx, plane, width, height, cockpitView);

  if (mode === 'title') drawTitle(ctx, width, height, simTime);
  else if (mode === 'help') drawHelp(ctx, width, height);
  else if (mode === 'paused') drawPause(ctx, width, height);
  else if (mode === 'report') drawSortieReport(ctx, width, height, missions, plane, crashed);
}

// Cockpit view: window pillars, coaming and a mirror, instruments big.
function drawWindscreenFrame(ctx2, w, h) {
  ctx2.fillStyle = 'rgba(30,24,38,0.96)';
  ctx2.beginPath();
  ctx2.moveTo(0, 0);
  ctx2.lineTo(w * 0.16, 0);
  ctx2.lineTo(w * 0.07, h * 0.52);
  ctx2.lineTo(0, h * 0.52);
  ctx2.closePath();
  ctx2.fill();
  ctx2.beginPath();
  ctx2.moveTo(w, 0);
  ctx2.lineTo(w * 0.84, 0);
  ctx2.lineTo(w * 0.93, h * 0.52);
  ctx2.lineTo(w, h * 0.52);
  ctx2.closePath();
  ctx2.fill();
  ctx2.fillRect(0, 0, w, h * 0.055);
  ctx2.strokeStyle = '#d9a85c';
  ctx2.lineWidth = 2;
  ctx2.beginPath();
  ctx2.moveTo(w * 0.16, h * 0.055);
  ctx2.lineTo(w * 0.07, h * 0.52);
  ctx2.moveTo(w * 0.84, h * 0.055);
  ctx2.lineTo(w * 0.93, h * 0.52);
  ctx2.stroke();
  // Slim centre pillar and a rear-view mirror clear of the compass tape.
  ctx2.fillStyle = 'rgba(30,24,38,0.92)';
  ctx2.fillRect(w / 2 - 3, h * 0.055, 6, h * 0.1);
  ctx2.fillStyle = '#9fc6d8';
  ctx2.beginPath();
  ctx2.roundRect(w / 2 - 46, h * 0.165, 92, 30, 8);
  ctx2.fill();
  ctx2.strokeStyle = '#d9a85c';
  ctx2.stroke();
  ctx2.fillStyle = 'rgba(255,220,170,0.75)';
  ctx2.beginPath();
  ctx2.ellipse(w / 2 + 16, h * 0.165 + 15, 26, 8, -0.25, 0, Math.PI * 2);
  ctx2.fill();
  // Prop arc ghosting across the glass.
  ctx2.strokeStyle = 'rgba(70,54,42,0.35)';
  ctx2.lineWidth = 9;
  ctx2.beginPath();
  ctx2.arc(w / 2, h * 0.52, h * 0.34, Math.PI * 1.15, Math.PI * 1.85);
  ctx2.stroke();
}

// ---- Deterministic screenshot scenes (?shot=1..4) -------------------------
function applyShotScene(shot) {
  resetSortie();
  mode = 'flying';
  simTime = 12.4;
  if (shot === 1) {
    // Cover: banking toward ring 3 over the river, full HUD.
    missions.ringIndex = 2;
    missions.ringsHit = 2;
    missions.centreHits = 1;
    missions.score = 450;
    missions.elapsed = 74;
    missions.message = 'Dead centre! +300';
    missions.messageUntil = simTime + 10;
    plane.x = 620; plane.z = -1780; plane.alt = 238;
    plane.heading = 0.78; plane.roll = 0.34; plane.pitch = 0.06;
    plane.speed = 63; plane.throttle = 0.72; plane.fuel = 86; plane.hull = 100;
  } else if (shot === 2) {
    // Low over the river into Amberwick, crate falling toward the green.
    missions.index = 1;
    missions.ringsHit = 8;
    missions.centreHits = 3;
    missions.score = 1950;
    missions.elapsed = 168;
    missions.crateDropped = true;
    missions.crate = { x: 1020, z: -1220, alt: 110, vx: 12, vz: -18, vspeed: -11 };
    missions.message = 'Crate away — watch the parachute';
    missions.messageUntil = simTime + 10;
    plane.x = 855; plane.z = -745; plane.alt = 162;
    plane.heading = 0.45; plane.roll = -0.22; plane.pitch = 0.03;
    plane.speed = 49; plane.throttle = 0.52; plane.fuel = 64; plane.hull = 96;
  } else if (shot === 3) {
    // Final approach: flaps down, runway and approach lights ahead.
    missions.index = 2;
    missions.ringsHit = 8;
    missions.centreHits = 3;
    missions.crateDistance = 38;
    missions.crateScore = 809;
    missions.score = 2759;
    missions.elapsed = 252;
    missions.message = 'Mail delivered 38 m from the green +809';
    missions.messageUntil = simTime + 10;
    plane.x = 150; plane.z = 960; plane.alt = 122;
    plane.heading = 0.13; plane.roll = -0.15; plane.pitch = -0.045;
    plane.speed = 37; plane.throttle = 0.3; plane.flaps = 2;
    plane.fuel = 41; plane.hull = 96; plane.vspeed = -2.4;
  } else if (shot === 4) {
    // Cockpit close view at dawn, instruments lit, rings ahead.
    cockpitView = true;
    missions.ringIndex = 5;
    missions.ringsHit = 5;
    missions.centreHits = 2;
    missions.score = 1200;
    missions.elapsed = 131;
    missions.message = 'Ring 5 threaded +150';
    missions.messageUntil = simTime + 10;
    const ring = RINGS[5];
    plane.x = ring.x - 330; plane.z = ring.z + 430; plane.alt = ring.alt + 18;
    plane.heading = 0.65; plane.roll = 0.16; plane.pitch = 0.04;
    plane.speed = 71; plane.throttle = 0.8; plane.fuel = 73; plane.hull = 100;
  }
}

const params = new URLSearchParams(window.location.search);
const shotParam = Number(params.get('shot'));
const frozenShot = shotParam >= 1 && shotParam <= 4;
if (frozenShot) applyShotScene(shotParam);

// ---- Loop -----------------------------------------------------------------
let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  if (!frozenShot && (mode === 'flying' || mode === 'title')) simulate(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
