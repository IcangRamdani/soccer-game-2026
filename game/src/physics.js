// 2.5D Ball physics: rolling friction, lofted arc, post bounces, net containment, corner & goal detection.

import { PITCH, getGoalPosts } from './pitch.js';
import { getBallWindAccel } from './weather.js';

const GRAVITY = 560, GROUND_DRAG = 1.44, AIR_DRAG = 0.25;
const BOUNCE_REST = 0.56, POST_REST = 0.82, BOARD_REST = 0.68;

export function createBall() {
  return {
    x: PITCH.cx, y: PITCH.cy, z: 0, vx: 0, vy: 0, vz: 0, radius: 9.4, spin: 0, rotation: 0,
    ownerId: null, lastTouchTeam: null, lastTouchPlayerId: null, kickLockTimer: 0,
    passTargetId: null, isShot: false, isThroughBall: false, throughBallTarget: null, trail: [],
  };
}

export function resetBall(b) {
  Object.assign(b, {
    x: PITCH.cx, y: PITCH.cy, z: 0, vx: 0, vy: 0, vz: 0, spin: 0,
    ownerId: null, kickLockTimer: 0, passTargetId: null, isShot: false, isThroughBall: false, throughBallTarget: null,
  });
  b.trail.length = 0;
}

export function launchBall(b, vx, vy, vz, player, opts = {}) {
  Object.assign(b, {
    ownerId: null, vx, vy, vz, lastTouchTeam: player.team, lastTouchPlayerId: player.id, kickLockTimer: 0.16,
    isShot: !!opts.isShot, isThroughBall: !!opts.isThroughBall,
    passTargetId: opts.passTargetId ?? null, throughBallTarget: opts.throughBallTarget ?? null,
    spin: vx * 0.014 + vy * 0.008,
  });
}

function containInNet(b, side, allowScoring) {
  const isLeft = side === 'left';
  const backX = isLeft ? PITCH.left - PITCH.goalDepth + b.radius : PITCH.right + PITCH.goalDepth - b.radius;
  if (isLeft ? b.x < backX : b.x > backX) {
    b.x = backX;
    b.vx = (isLeft ? 1 : -1) * Math.abs(b.vx) * 0.14;
    b.vy *= 0.45;
  }
  const frontX = isLeft ? PITCH.left - b.radius - 2 : PITCH.right + b.radius + 2;
  if (!allowScoring && (isLeft ? b.x > frontX : b.x < frontX)) {
    b.x = frontX;
    b.vx = (isLeft ? -1 : 1) * Math.abs(b.vx) * 0.2;
  }
  if (b.y < PITCH.goalTop + b.radius) { b.y = PITCH.goalTop + b.radius; b.vy = Math.abs(b.vy) * 0.25; }
  else if (b.y > PITCH.goalBottom - b.radius) { b.y = PITCH.goalBottom - b.radius; b.vy = -Math.abs(b.vy) * 0.25; }
}

export function updateBallPhysics(b, dt, allowScoring, cb, weather = null) {
  if (b.kickLockTimer > 0) b.kickLockTimer = Math.max(0, b.kickLockTimer - dt);

  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 195 || b.z > 5) {
    b.trail.push({ x: b.x, y: b.y, z: b.z, alpha: Math.min(0.9, (speed - 120) / 480 + b.z * 0.016), isShot: b.isShot, isThroughBall: b.isThroughBall });
    if (b.trail.length > 16) b.trail.shift();
  } else if (b.trail.length > 0) b.trail.shift();

  for (let i = b.trail.length - 1; i >= 0; i--) {
    if ((b.trail[i].alpha -= dt * 2.9) <= 0) b.trail.splice(i, 1);
  }

  if (b.ownerId !== null) {
    b.z = Math.max(0, b.z - dt * 60);
    b.vz = 0;
    b.rotation += speed * dt * 0.07;
    return null;
  }

  if (weather) {
    const wa = getBallWindAccel(weather, b);
    b.vx += wa.ax * dt;
    b.vy += wa.ay * dt;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.z > 0 || b.vz !== 0) {
    b.vz -= GRAVITY * dt;
    b.z += b.vz * dt;
    if (b.z <= 0) {
      b.z = 0;
      if (Math.abs(b.vz) > 48) b.vz = -b.vz * BOUNCE_REST;
      else { b.vz = 0; b.isShot = false; }
    }
  } else b.z = 0;

  const drag = Math.exp(-(b.z > 1 ? AIR_DRAG : GROUND_DRAG) * dt);
  b.vx *= drag;
  b.vy *= drag;
  if (Math.hypot(b.vx, b.vy) < 4 && b.z === 0) {
    b.vx = b.vy = 0;
    b.isShot = b.isThroughBall = false;
    b.throughBallTarget = b.passTargetId = null;
  }
  b.rotation += Math.hypot(b.vx, b.vy) * dt * 0.085;

  for (const post of getGoalPosts()) {
    const dx = b.x - post.x, dy = b.y - post.y, dist = Math.hypot(dx, dy), minD = b.radius + PITCH.postRadius;
    if (dist < minD && dist > 1e-4 && b.z <= PITCH.crossbarHeight + 8) {
      const nx = dx / dist, ny = dy / dist;
      b.x = post.x + nx * minD;
      b.y = post.y + ny * minD;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + POST_REST) * vn * nx;
        b.vy -= (1 + POST_REST) * vn * ny;
        b.vz = Math.max(b.vz, 55);
        cb?.onPostHit?.(post);
      }
    }
  }

  const inMouth = b.y > PITCH.goalTop + b.radius * 0.45 && b.y < PITCH.goalBottom - b.radius * 0.45;
  if (allowScoring && inMouth && b.z <= PITCH.crossbarHeight + 4) {
    if (b.x < PITCH.left - b.radius * 0.45) return 'blue';
    if (b.x > PITCH.right + b.radius * 0.45) return 'red';
  }
  if (inMouth && b.x < PITCH.left) { containInNet(b, 'left', allowScoring); return null; }
  if (inMouth && b.x > PITCH.right) { containInNet(b, 'right', allowScoring); return null; }

  if (b.y < PITCH.top + b.radius) { b.y = PITCH.top + b.radius; b.vy = Math.abs(b.vy) * BOARD_REST; b.vx *= 0.9; }
  else if (b.y > PITCH.bottom - b.radius) { b.y = PITCH.bottom - b.radius; b.vy = -Math.abs(b.vy) * BOARD_REST; b.vx *= 0.9; }

  if (!inMouth || b.z > PITCH.crossbarHeight + 4) {
    if (b.x < PITCH.left + b.radius) {
      if (allowScoring && !inMouth && b.lastTouchTeam === 'red' && cb?.onCorner) {
        cb.onCorner({ team: 'blue', x: PITCH.left + 8, y: b.y < PITCH.cy ? PITCH.top + 8 : PITCH.bottom - 8 });
        return null;
      }
      b.x = PITCH.left + b.radius; b.vx = Math.abs(b.vx) * BOARD_REST; b.vy *= 0.9;
      if (inMouth && b.z > PITCH.crossbarHeight + 4) cb?.onPostHit?.({ x: PITCH.left, y: b.y, side: 'left' });
    } else if (b.x > PITCH.right - b.radius) {
      if (allowScoring && !inMouth && b.lastTouchTeam === 'blue' && cb?.onCorner) {
        cb.onCorner({ team: 'red', x: PITCH.right - 8, y: b.y < PITCH.cy ? PITCH.top + 8 : PITCH.bottom - 8 });
        return null;
      }
      b.x = PITCH.right - b.radius; b.vx = -Math.abs(b.vx) * BOARD_REST; b.vy *= 0.9;
      if (inMouth && b.z > PITCH.crossbarHeight + 4) cb?.onPostHit?.({ x: PITCH.right, y: b.y, side: 'right' });
    }
  }
  return null;
}
