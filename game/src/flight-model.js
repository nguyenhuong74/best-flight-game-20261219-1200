// flight-model.js — the aeroplane's physics: throttle, lift, stall, wind,
// fuel burn and hull damage. Pure numbers, no drawing, so it can be tested
// headlessly by importing it in Node.

export const STALL_SPEED = 26;      // m/s, below this the wing lets go
export const MAX_SPEED = 92;        // m/s at full throttle, level
export const CEILING = 620;         // metres, soft service ceiling

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function headingDeg(heading) {
  let d = Math.round((heading * 180 / Math.PI) % 360);
  if (d < 0) d += 360;
  return d === 0 ? 360 : d;
}

// A fresh courier on the dawn ramp, engine idling, tanks full.
export function createAircraft() {
  return {
    x: 0, z: -900,            // world metres; runway runs north from origin
    alt: 140,                 // metres above the fields
    heading: 0,               // radians, 0 = north (-z is north on the map)
    pitch: 0.02, roll: 0,     // radians
    speed: 52,                // m/s
    throttle: 0.62,           // 0..1
    flaps: 0,                 // 0, 1 or 2 notches
    brake: false,
    fuel: 100, hull: 100,     // percent
    vspeed: 0,                // m/s, for the variometer
    stalled: false,
    onGround: false,
    propPhase: 0,
    gust: 0,                  // current wind push, m/s sideways
    shake: 0,                 // camera shake after a hard knock
  };
}

// input: {pitch:-1..1, roll:-1..1, throttleDelta, flapsDelta, brake}
// dt in seconds. Returns events: 'stall', 'hard-contact', 'landed', 'crashed'.
export function stepFlight(plane, input, dt, time) {
  const events = [];
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (input.flapsDelta) plane.flaps = clamp(plane.flaps + input.flapsDelta, 0, 2);
  plane.brake = !!input.brake;

  // Wind: slow dawn gusts that shove the nose and rock the wings.
  plane.gust = Math.sin(time * 0.35) * 2.4 + Math.sin(time * 1.7 + 1.3) * 1.1;

  // Controls bite harder with airspeed; at walking pace they feel like soup.
  const authority = clamp(plane.speed / 55, 0.25, 1.15);
  const targetRoll = input.roll * 0.95 * authority + plane.gust * 0.012;
  plane.roll = lerp(plane.roll, targetRoll, 1 - Math.exp(-dt * 3.2));
  const targetPitch = input.pitch * 0.42 * authority;
  plane.pitch = lerp(plane.pitch, targetPitch, 1 - Math.exp(-dt * 2.4));

  // Banked lift turns the aircraft; steeper bank, tighter turn.
  plane.heading = wrapAngle(plane.heading + Math.sin(plane.roll) * 0.62 * authority * dt * (52 / Math.max(30, plane.speed)));

  // Energy: engine pushes, drag and climbing bleed, diving pays back.
  const flapDrag = plane.flaps * 3.0;
  const brakeDrag = plane.brake ? 14 : 0;
  const cruise = 18 + plane.throttle * (MAX_SPEED - 18);
  const gravityTrade = -Math.sin(plane.pitch) * 26;
  const targetSpeed = clamp(cruise + gravityTrade - flapDrag - brakeDrag, 8, 118);
  plane.speed = lerp(plane.speed, targetSpeed, 1 - Math.exp(-dt * 0.55));

  // Stall: too slow for the flap setting and the nose drops by itself.
  const stallAt = STALL_SPEED - plane.flaps * 3.5;
  const wasStalled = plane.stalled;
  plane.stalled = plane.speed < stallAt && !plane.onGround;
  if (plane.stalled) {
    plane.pitch = lerp(plane.pitch, -0.34, 1 - Math.exp(-dt * 2.0));
    if (!wasStalled) events.push('stall');
  }

  // Vertical motion from pitch and lift; near the ceiling lift fades.
  const liftFade = clamp(1 - Math.max(0, plane.alt - CEILING) / 220, 0.15, 1);
  let climb = Math.sin(plane.pitch) * plane.speed * liftFade;
  if (plane.stalled) climb -= 7;
  if (plane.speed < stallAt + 6 && !plane.onGround) climb -= (stallAt + 6 - plane.speed) * 0.38;
  // Ground effect: the last metres cushion the sink, as wings really do.
  if (plane.alt < 16 && climb < 0) climb *= 0.45 + plane.alt / 16 * 0.55;
  plane.vspeed = lerp(plane.vspeed, climb, 1 - Math.exp(-dt * 3));
  plane.alt += plane.vspeed * dt;

  // Ground contact: gentle and wings-level is a landing, anything else hurts.
  if (plane.alt <= 2.2) {
    plane.alt = 2.2;
    const sink = -plane.vspeed;
    if (!plane.onGround) {
      if (sink > 7.5 || Math.abs(plane.roll) > 0.55 || plane.speed > 78) {
        plane.hull = clamp(plane.hull - (10 + sink * 3.2), 0, 100);
        plane.shake = 1;
        events.push(plane.hull <= 0 ? 'crashed' : 'hard-contact');
      } else if (sink > 0.6) {
        plane.hull = clamp(plane.hull - Math.max(0, sink - 3) * 1.6, 0, 100);
        events.push('landed');
      }
    }
    plane.onGround = true;
    plane.vspeed = Math.max(0, plane.vspeed);
    if (plane.pitch > 0.10 && plane.speed > stallAt + 4) plane.onGround = false; // rotate and lift off
    if (plane.onGround) plane.pitch = lerp(plane.pitch, 0.01, 1 - Math.exp(-dt * 4));
  } else if (plane.alt > 6) {
    plane.onGround = false;
  }

  // Travel over the ground, plus a whisper of sideways gust drift.
  const groundSpeed = plane.onGround ? plane.speed : plane.speed * Math.cos(plane.pitch);
  plane.x += Math.sin(plane.heading) * groundSpeed * dt + Math.cos(plane.heading) * plane.gust * dt * 0.35;
  plane.z -= Math.cos(plane.heading) * groundSpeed * dt - Math.sin(plane.heading) * plane.gust * dt * 0.35;

  // Fuel: the courier's tank is the sortie clock.
  if (plane.fuel > 0) plane.fuel = clamp(plane.fuel - dt * (0.22 + plane.throttle * 0.85), 0, 100);
  else plane.throttle = lerp(plane.throttle, 0, 1 - Math.exp(-dt * 1.5));

  plane.propPhase = (plane.propPhase + dt * (6 + plane.throttle * 46)) % (Math.PI * 2);
  plane.shake = Math.max(0, plane.shake - dt * 1.6);
  return events;
}

// How close the nose points at a world target, for guidance cues.
export function bearingTo(plane, tx, tz) {
  const dx = tx - plane.x, dz = tz - plane.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  return { dist, bearing, offBy: wrapAngle(bearing - plane.heading) };
}
