// 2.5D Ball physics: rolling friction, lofted arc, post bounces, net containment, and goal detection.

import { PITCH, getGoalPosts } from './pitch.js';

const GRAVITY = 560;
const GROUND_DRAG = 1.48;
const AIR_DRAG = 0.26;
const BOUNCE_RESTITUTION = 0.56;
const POST_RESTITUTION = 0.82;
const BOARD_RESTITUTION = 0.68;

export function createBall() {
  return {
    x: PITCH.cx,
    y: PITCH.cy,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 8.5,
    spin: 0,
    rotation: 0,
    ownerId: null,
    lastTouchTeam: null,
    lastTouchPlayerId: null,
    kickLockTimer: 0,
    passTargetId: null,
    isShot: false,
    trail: [],
  };
}

export function resetBall(ball) {
  ball.x = PITCH.cx;
  ball.y = PITCH.cy;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.ownerId = null;
  ball.kickLockTimer = 0;
  ball.passTargetId = null;
  ball.isShot = false;
  ball.trail.length = 0;
}

export function launchBall(ball, vx, vy, vz, player, { isShot = false, passTargetId = null } = {}) {
  ball.ownerId = null;
  ball.vx = vx;
  ball.vy = vy;
  ball.vz = vz;
  ball.lastTouchTeam = player.team;
  ball.lastTouchPlayerId = player.id;
  ball.kickLockTimer = 0.16;
  ball.passTargetId = passTargetId;
  ball.isShot = isShot;
  ball.spin = (vx * 0.014) + (vy * 0.008);
}

export function updateBallPhysics(ball, dt, allowScoring, callbacks) {
  if (ball.kickLockTimer > 0) {
    ball.kickLockTimer = Math.max(0, ball.kickLockTimer - dt);
  }

  // Track high-speed trail for visual readability
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 210 || ball.z > 6) {
    ball.trail.push({
      x: ball.x,
      y: ball.y,
      z: ball.z,
      alpha: Math.min(0.85, (speed - 140) / 520 + ball.z * 0.015),
      isShot: ball.isShot,
    });
    if (ball.trail.length > 14) ball.trail.shift();
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }

  for (let i = ball.trail.length - 1; i >= 0; i--) {
    ball.trail[i].alpha -= dt * 3.1;
    if (ball.trail[i].alpha <= 0) {
      ball.trail.splice(i, 1);
    }
  }

  // If owned by a dribbler, position is synced in players.js
  if (ball.ownerId !== null) {
    ball.z = Math.max(0, ball.z - dt * 60);
    ball.vz = 0;
    ball.rotation += speed * dt * 0.07;
    return null;
  }

  // Integrate 3D position and vertical gravity / ground bounce
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= GRAVITY * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 48) {
        ball.vz = -ball.vz * BOUNCE_RESTITUTION;
      } else {
        ball.vz = 0;
        ball.isShot = false;
      }
    }
  } else {
    ball.z = 0;
  }

  // Grass friction vs air drag
  const drag = ball.z > 1 ? Math.exp(-AIR_DRAG * dt) : Math.exp(-GROUND_DRAG * dt);
  ball.vx *= drag;
  ball.vy *= drag;

  if (Math.hypot(ball.vx, ball.vy) < 4 && ball.z === 0) {
    ball.vx = 0;
    ball.vy = 0;
    ball.isShot = false;
    ball.passTargetId = null;
  }

  ball.rotation += Math.hypot(ball.vx, ball.vy) * dt * 0.085;

  // Collide with the 4 metal goalposts
  const posts = getGoalPosts();
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const dist = Math.hypot(dx, dy);
    const minDist = ball.radius + PITCH.postRadius;
    if (dist < minDist && dist > 0.0001 && ball.z <= PITCH.crossbarHeight + 8) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = post.x + nx * minDist;
      ball.y = post.y + ny * minDist;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= (1 + POST_RESTITUTION) * vn * nx;
        ball.vy -= (1 + POST_RESTITUTION) * vn * ny;
        ball.vz = Math.max(ball.vz, 55);
        if (callbacks?.onPostHit) callbacks.onPostHit(post);
      }
    }
  }

  const inGoalMouthY =
    ball.y > PITCH.goalTop + ball.radius * 0.5 &&
    ball.y < PITCH.goalBottom - ball.radius * 0.5;

  // Check goals BEFORE clamping left/right endlines
  if (allowScoring && inGoalMouthY) {
    // Blue scores in left goal (Red's goal)
    if (ball.x < PITCH.left - ball.radius * 0.45 && ball.z <= PITCH.crossbarHeight + 4) {
      return 'blue';
    }
    // Red scores in right goal (Blue's goal)
    if (ball.x > PITCH.right + ball.radius * 0.45 && ball.z <= PITCH.crossbarHeight + 4) {
      return 'red';
    }
  }

  // If ball is inside either goal box (during goal celebration), keep it nestled inside the net
  if (ball.x < PITCH.left && inGoalMouthY) {
    const backX = PITCH.left - PITCH.goalDepth + ball.radius;
    if (ball.x < backX) {
      ball.x = backX;
      ball.vx = Math.abs(ball.vx) * 0.14;
      ball.vy *= 0.45;
    }
    if (!allowScoring && ball.x > PITCH.left - ball.radius - 2) {
      ball.x = PITCH.left - ball.radius - 2;
      ball.vx = -Math.abs(ball.vx) * 0.2;
    }
    if (ball.y < PITCH.goalTop + ball.radius) {
      ball.y = PITCH.goalTop + ball.radius;
      ball.vy = Math.abs(ball.vy) * 0.25;
    } else if (ball.y > PITCH.goalBottom - ball.radius) {
      ball.y = PITCH.goalBottom - ball.radius;
      ball.vy = -Math.abs(ball.vy) * 0.25;
    }
    return null;
  }

  if (ball.x > PITCH.right && inGoalMouthY) {
    const backX = PITCH.right + PITCH.goalDepth - ball.radius;
    if (ball.x > backX) {
      ball.x = backX;
      ball.vx = -Math.abs(ball.vx) * 0.14;
      ball.vy *= 0.45;
    }
    if (!allowScoring && ball.x < PITCH.right + ball.radius + 2) {
      ball.x = PITCH.right + ball.radius + 2;
      ball.vx = Math.abs(ball.vx) * 0.2;
    }
    if (ball.y < PITCH.goalTop + ball.radius) {
      ball.y = PITCH.goalTop + ball.radius;
      ball.vy = Math.abs(ball.vy) * 0.25;
    } else if (ball.y > PITCH.goalBottom - ball.radius) {
      ball.y = PITCH.goalBottom - ball.radius;
      ball.vy = -Math.abs(ball.vy) * 0.25;
    }
    return null;
  }

  // Touchline & endline soft bounce (keeps 5v5 arcade play continuous and fast)
  if (ball.y < PITCH.top + ball.radius) {
    ball.y = PITCH.top + ball.radius;
    ball.vy = Math.abs(ball.vy) * BOARD_RESTITUTION;
    ball.vx *= 0.9;
  } else if (ball.y > PITCH.bottom - ball.radius) {
    ball.y = PITCH.bottom - ball.radius;
    ball.vy = -Math.abs(ball.vy) * BOARD_RESTITUTION;
    ball.vx *= 0.9;
  }

  if (!inGoalMouthY || ball.z > PITCH.crossbarHeight + 4) {
    if (ball.x < PITCH.left + ball.radius) {
      ball.x = PITCH.left + ball.radius;
      ball.vx = Math.abs(ball.vx) * BOARD_RESTITUTION;
      ball.vy *= 0.9;
      if (inGoalMouthY && ball.z > PITCH.crossbarHeight + 4 && callbacks?.onPostHit) {
        callbacks.onPostHit({ x: PITCH.left, y: ball.y, side: 'left' });
      }
    } else if (ball.x > PITCH.right - ball.radius) {
      ball.x = PITCH.right - ball.radius;
      ball.vx = -Math.abs(ball.vx) * BOARD_RESTITUTION;
      ball.vy *= 0.9;
      if (inGoalMouthY && ball.z > PITCH.crossbarHeight + 4 && callbacks?.onPostHit) {
        callbacks.onPostHit({ x: PITCH.right, y: ball.y, side: 'right' });
      }
    }
  }

  return null;
}
