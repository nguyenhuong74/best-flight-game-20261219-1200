// missions.js — the dawn courier's three jobs: thread the amber rings,
// drop the mail crate over Amberwick, then bring her home to the runway.
// Scoring rewards smooth, disciplined flying over raw speed.

import { clamp, bearingTo } from './flight-model.js';
import { RUNWAY, CARGO_TARGET } from './terrain.js';

// Ring gates arc north-east over the river, climbing then descending.
export const RINGS = [
  { x: 120, z: -1350, alt: 170 },
  { x: 520, z: -1850, alt: 215 },
  { x: 980, z: -2150, alt: 260 },
  { x: 1420, z: -2050, alt: 300 },
  { x: 1680, z: -1600, alt: 285 },
  { x: 1560, z: -1080, alt: 240 },
  { x: 1120, z: -760, alt: 200 },
  { x: 560, z: -620, alt: 165 },
];
export const RING_RADIUS = 46;

export const MISSION_DEFS = [
  {
    id: 'rings', name: 'Mission 1 · Amber Rings',
    brief: 'Thread all 8 glowing rings in order. Centre hits pay double.',
  },
  {
    id: 'cargo', name: 'Mission 2 · Mail for Amberwick',
    brief: 'Fly over the village target and press SPACE to drop the mail crate.',
  },
  {
    id: 'landing', name: 'Mission 3 · Bring Her Home',
    brief: 'Land on the home runway: slow, wings level, gentle sink.',
  },
];

export function createMissionState() {
  return {
    index: 0,               // which of the three jobs is active
    ringIndex: 0,
    ringsHit: 0, centreHits: 0,
    crate: null,            // {x,z,alt,vx,vz,vspeed} while falling
    crateDropped: false, crateScore: 0, crateDistance: null,
    landed: false, landingScore: 0,
    score: 0, elapsed: 0,
    message: '', messageUntil: 0,
    finished: false,
  };
}

export function currentObjective(state, plane) {
  const def = MISSION_DEFS[state.index];
  if (!def) return { label: 'Sortie complete', x: RUNWAY.x, z: RUNWAY.z, alt: 0 };
  if (def.id === 'rings') {
    const ring = RINGS[Math.min(state.ringIndex, RINGS.length - 1)];
    return { label: `Ring ${state.ringIndex + 1} of ${RINGS.length}`, x: ring.x, z: ring.z, alt: ring.alt };
  }
  if (def.id === 'cargo') {
    return { label: state.crateDropped ? 'Crate away…' : 'Village target — SPACE to drop', x: CARGO_TARGET.x, z: CARGO_TARGET.z, alt: 0 };
  }
  return { label: 'Home runway — land gently', x: RUNWAY.x, z: RUNWAY.z + 120, alt: 0 };
}

function say(state, text, time, seconds = 3.2) {
  state.message = text;
  state.messageUntil = time + seconds;
}

// Advance the active mission. Returns event strings for sound and banners.
export function stepMissions(state, plane, dt, time, flightEvents) {
  const events = [];
  if (state.finished) return events;
  state.elapsed += dt;
  const def = MISSION_DEFS[state.index];
  if (!def) { state.finished = true; return events; }

  if (def.id === 'rings') {
    const ring = RINGS[state.ringIndex];
    if (ring) {
      const dx = plane.x - ring.x, dz = plane.z - ring.z, da = plane.alt - ring.alt;
      const dist = Math.hypot(dx, dz, da);
      if (dist < RING_RADIUS) {
        const centred = dist < RING_RADIUS * 0.45;
        state.ringsHit++;
        if (centred) state.centreHits++;
        const gained = centred ? 300 : 150;
        state.score += gained;
        state.ringIndex++;
        events.push(centred ? 'ring-centre' : 'ring');
        say(state, centred ? `Dead centre! +${gained}` : `Ring ${state.ringsHit} threaded +${gained}`, time);
        if (state.ringIndex >= RINGS.length) {
          state.index++;
          say(state, 'Rings complete — mail for Amberwick next', time, 4.5);
          events.push('mission-done');
        }
      }
    }
  }

  if (def.id === 'cargo') {
    if (state.crate) {
      const crate = state.crate;
      crate.vspeed -= 9.8 * dt * 0.55;          // parachute drag
      crate.vspeed = Math.max(crate.vspeed, -13);
      crate.alt += crate.vspeed * dt;
      crate.x += crate.vx * dt + plane.gust * dt * 0.6;
      crate.z += crate.vz * dt;
      crate.vx *= Math.exp(-dt * 0.7);
      crate.vz *= Math.exp(-dt * 0.7);
      if (crate.alt <= 2) {
        const dist = Math.hypot(crate.x - CARGO_TARGET.x, crate.z - CARGO_TARGET.z);
        state.crateDistance = Math.round(dist);
        state.crateScore = Math.round(clamp(900 - dist * 2.4, 60, 900));
        state.score += state.crateScore;
        state.crate = null;
        state.index++;
        events.push('crate-landed');
        say(state, `Mail delivered ${state.crateDistance} m from the green +${state.crateScore}`, time, 5);
      }
    }
  }

  if (def.id === 'landing') {
    const onRunway = Math.abs(plane.x - RUNWAY.x) < RUNWAY.width / 2 &&
      Math.abs(plane.z - RUNWAY.z) < RUNWAY.length / 2;
    if (flightEvents.includes('landed') || (plane.onGround && plane.speed < 16)) {
      if (onRunway && plane.speed < 30) {
        const centreBonus = Math.round(clamp(300 - Math.abs(plane.x - RUNWAY.x) * 9, 0, 300));
        const gentleBonus = Math.round(clamp(plane.hull * 4, 0, 400));
        const fuelBonus = Math.round(plane.fuel * 3);
        state.landingScore = 500 + centreBonus + gentleBonus + fuelBonus;
        state.score += state.landingScore;
        state.landed = true;
        state.finished = true;
        events.push('sortie-complete');
        say(state, `Home safe. Landing +${state.landingScore}`, time, 6);
      } else if (plane.onGround && plane.speed < 16 && !onRunway) {
        say(state, 'That was a field, not the runway — take off and try again', time, 4);
      }
    }
  }

  // Small time bonus pressure: dawdling costs a point a second after 4 min.
  if (state.elapsed > 240 && state.score > 0) state.score = Math.max(0, state.score - dt * 2);
  return events;
}

// Release the mail crate with the aircraft's momentum.
export function dropCrate(state, plane, time) {
  const def = MISSION_DEFS[state.index];
  if (!def || def.id !== 'cargo' || state.crate || state.crateDropped) return false;
  state.crateDropped = true;
  state.crate = {
    x: plane.x, z: plane.z, alt: plane.alt - 3,
    vx: Math.sin(plane.heading) * plane.speed * 0.82,
    vz: -Math.cos(plane.heading) * plane.speed * 0.82,
    vspeed: plane.vspeed,
  };
  say(state, 'Crate away — watch the parachute', time);
  return true;
}

// Draw the rings: next one bright amber, the rest faint guides.
export function drawRings(ctx, cam, state, time) {
  if (MISSION_DEFS[state.index]?.id !== 'rings') return;
  const sorted = RINGS
    .map((ring, i) => ({ ring, i, p: cam.project(ring.x, ring.alt, ring.z) }))
    .filter((o) => o.p && o.i >= state.ringIndex)
    .sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { ring, i, p } of sorted) {
    const isNext = i === state.ringIndex;
    const radius = RING_RADIUS * p.scale;
    if (radius < 3) continue;
    const pulse = isNext ? 0.82 + 0.18 * Math.sin(time * 4.2) : 0.4;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = isNext ? '#ffb84d' : 'rgba(255,200,130,0.75)';
    ctx.lineWidth = clamp(radius * 0.09, 2, 13);
    ctx.shadowColor = '#ff9a2e';
    ctx.shadowBlur = isNext ? 26 : 8;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius, radius * 0.96, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,246,220,0.9)';
    ctx.lineWidth = clamp(radius * 0.028, 1, 4);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius * 0.93, radius * 0.89, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Corner beacons so the gate reads at a glance when shrunk.
    ctx.fillStyle = '#ffe9bd';
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + time * (isNext ? 0.9 : 0.2);
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius * 0.96, clamp(radius * 0.055, 1.6, 7), 0, Math.PI * 2);
      ctx.fill();
    }
    if (isNext && radius > 26) {
      ctx.fillStyle = '#fff3d6';
      ctx.font = `bold ${clamp(radius * 0.34, 13, 30)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), p.x, p.y - radius - 10);
    }
    ctx.restore();
    void ring;
  }
}

// The village green target: concentric rings and a flag.
export function drawCargoTarget(ctx, cam, state, time) {
  if (MISSION_DEFS[state.index]?.id !== 'cargo' && !state.crate) return;
  const rings = [
    { r: 150, colour: 'rgba(255,120,80,0.5)' },
    { r: 100, colour: 'rgba(255,240,210,0.55)' },
    { r: 55, colour: 'rgba(255,120,80,0.65)' },
    { r: 22, colour: 'rgba(255,240,210,0.8)' },
  ];
  for (const ring of rings) {
    const pts = [];
    for (let k = 0; k <= 28; k++) {
      const a = k / 28 * Math.PI * 2;
      const p = cam.project(CARGO_TARGET.x + Math.cos(a) * ring.r, 0.5, CARGO_TARGET.z + Math.sin(a) * ring.r);
      if (!p) { pts.length = 0; break; }
      pts.push(p);
    }
    if (!pts.length) continue;
    ctx.fillStyle = ring.colour;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
  }
  // Smoke flare so the target is findable from altitude.
  const base = cam.project(CARGO_TARGET.x, 0, CARGO_TARGET.z);
  if (base) {
    for (let i = 0; i < 7; i++) {
      const rise = ((time * 14 + i * 17) % 120);
      const p = cam.project(CARGO_TARGET.x + Math.sin(time + i) * 6, rise, CARGO_TARGET.z);
      if (!p) continue;
      ctx.fillStyle = `rgba(255,150,90,${0.4 * (1 - rise / 120)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp((6 + rise * 0.16) * p.scale, 2, 26), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // The falling crate under its striped parachute.
  if (state.crate) {
    const c = state.crate;
    const p = cam.project(c.x, c.alt, c.z);
    if (p) {
      const s = clamp(p.scale, 0.04, 2.4);
      ctx.strokeStyle = 'rgba(60,45,35,0.85)';
      ctx.lineWidth = Math.max(1, 1.6 * s);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x + side * 17 * s, p.y - 20 * s);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.fillStyle = '#c94f38';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 20 * s, 19 * s, 10 * s, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#f3e5c8';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 20 * s, 8 * s, 10 * s, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#8a6238';
      ctx.fillRect(p.x - 6 * s, p.y, 12 * s, 10 * s);
      ctx.strokeStyle = '#5f4226';
      ctx.strokeRect(p.x - 6 * s, p.y, 12 * s, 10 * s);
    }
  }
}

// Guidance readout for the HUD: distance and a turn arrow to the objective.
export function objectiveReadout(state, plane) {
  const obj = currentObjective(state, plane);
  const { dist, offBy } = bearingTo(plane, obj.x, obj.z);
  const arrow = Math.abs(offBy) < 0.14 ? '▲' : offBy > 0 ? '▶' : '◀';
  return { ...obj, dist: Math.round(dist), offBy, arrow };
}
