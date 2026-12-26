import { PITCH } from './types';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface BallPhysicsState {
  pos: Vec3Like;
  vel: Vec3Like;
  /** Angular velocity (rad/s) for Magnus spin */
  omega: Vec3Like;
  grounded: boolean;
}

export interface BallStepResult {
  bounced: boolean;
  bounceSpeed: number;
  hitPost: boolean;
  postSpeed: number;
  scoredSide: 'home' | 'away' | null; // team that SCORED
  outOfBounds: 'touchline' | 'goalline' | null;
}

/**
 * Reusable constants for FIFA match ball aerodynamics:
 * Air density rho = 1.225 kg/m^3, cross section A = pi * r^2 ~= 0.152 m^2,
 * drag coefficient Cd ~= 0.25, Magnus coefficient S ~= 0.0042.
 */
const AIR_RHO = 1.225;
const BALL_AREA = Math.PI * PITCH.BALL_RADIUS * PITCH.BALL_RADIUS;
const DRAG_COEFF = 0.25;
const MAGNUS_COEFF = 0.0042;
const RESTITUTION = 0.62;
const POST_RADIUS = 0.075;

/**
 * Advances ball physics in-place (zero allocations) using Semi-Implicit Euler:
 * - Gravity: -9.81 m/s^2
 * - Aerodynamic drag: Fd = -0.5 * rho * Cd * A * |v| * v
 * - Magnus force: Fm = S * (omega x v)
 * - Wet/dry grass rolling friction & spin decay
 * - Goalpost/crossbar rigid collision & goal-line detection
 */
export function stepBallPhysics(
  state: BallPhysicsState,
  dt: number,
  moisture: number,
  out: BallStepResult,
): BallStepResult {
  out.bounced = false;
  out.bounceSpeed = 0;
  out.hitPost = false;
  out.postSpeed = 0;
  out.scoredSide = null;
  out.outOfBounds = null;

  const p = state.pos;
  const v = state.vel;
  const w = state.omega;
  const m = PITCH.BALL_MASS;
  const r = PITCH.BALL_RADIUS;

  const speedSq = v.x * v.x + v.y * v.y + v.z * v.z;
  const speed = Math.sqrt(speedSq);

  // Aerodynamic drag
  let ax = 0;
  let ay = -PITCH.GRAVITY;
  let az = 0;

  if (speed > 0.0001) {
    const dragMag = (0.5 * AIR_RHO * DRAG_COEFF * BALL_AREA * speed) / m;
    ax -= v.x * dragMag;
    ay -= v.y * dragMag;
    az -= v.z * dragMag;
  }

  // Magnus force: F_M = S * (omega x v)
  const mx = w.y * v.z - w.z * v.y;
  const my = w.z * v.x - w.x * v.z;
  const mz = w.x * v.y - w.y * v.x;
  const magnusScale = MAGNUS_COEFF / m;
  ax += mx * magnusScale;
  ay += my * magnusScale;
  az += mz * magnusScale;

  const prevX = p.x;
  const prevY = p.y;
  const prevZ = p.z;

  // Semi-Implicit Euler: update velocity first, then position
  v.x += ax * dt;
  v.y += ay * dt;
  v.z += az * dt;

  p.x += v.x * dt;
  p.y += v.y * dt;
  p.z += v.z * dt;

  // Ground plane Y = 0 collision
  if (p.y <= r) {
    p.y = r;
    if (v.y < -0.55) {
      out.bounced = true;
      out.bounceSpeed = -v.y;
      // Wet turf skips slightly faster horizontally and keeps a touch less vertical bounce
      const dampY = RESTITUTION * (1 - moisture * 0.08);
      v.y = -v.y * dampY;
      // Transfer a tiny portion of spin into horizontal turf bite
      v.x += w.z * 0.025;
      v.z -= w.x * 0.025;
      v.x *= 0.92 + moisture * 0.04;
      v.z *= 0.92 + moisture * 0.04;
      w.x *= 0.85;
      w.y *= 0.85;
      w.z *= 0.85;
      state.grounded = false;
    } else {
      v.y = 0;
      state.grounded = true;
      // Rolling friction (drier grass = more friction, wetter = faster roll)
      const muRoll = 0.24 - moisture * 0.09; // ~0.15..0.24
      const hSpeed = Math.hypot(v.x, v.z);
      if (hSpeed > 0.04) {
        const decel = Math.min(hSpeed, muRoll * PITCH.GRAVITY * dt);
        const factor = (hSpeed - decel) / hSpeed;
        v.x *= factor;
        v.z *= factor;
        // Rolling couples spin to ground velocity
        w.z = -v.x / r;
        w.x = v.z / r;
      } else {
        v.x = 0;
        v.z = 0;
        w.x = 0;
        w.z = 0;
      }
    }
  } else {
    state.grounded = false;
    // Gentle air spin decay
    const spinDecay = Math.exp(-0.35 * dt);
    w.x *= spinDecay;
    w.y *= spinDecay;
    w.z *= spinDecay;
  }

  // Goalpost & crossbar collisions on both ends (x = -HALF_L and x = +HALF_L)
  const combinedR = r + POST_RADIUS;
  for (let sideSign = -1; sideSign <= 1; sideSign += 2) {
    const gx = sideSign * PITCH.HALF_L;
    if (Math.abs(p.x - gx) < combinedR + 0.35) {
      // Left and right vertical posts
      if (p.y <= PITCH.GOAL_HEIGHT + r) {
        for (let zSign = -1; zSign <= 1; zSign += 2) {
          const gz = zSign * PITCH.GOAL_HALF_W;
          const dx = p.x - gx;
          const dz = p.z - gz;
          const dist = Math.hypot(dx, dz);
          if (dist < combinedR && dist > 0.0001) {
            const nx = dx / dist;
            const nz = dz / dist;
            p.x = gx + nx * combinedR;
            p.z = gz + nz * combinedR;
            const vn = v.x * nx + v.z * nz;
            if (vn < 0) {
              v.x -= 1.82 * vn * nx;
              v.z -= 1.82 * vn * nz;
              out.hitPost = true;
              out.postSpeed = -vn;
            }
          }
        }
      }
      // Crossbar
      if (Math.abs(p.z) <= PITCH.GOAL_HALF_W + r) {
        const dx = p.x - gx;
        const dy = p.y - PITCH.GOAL_HEIGHT;
        const dist = Math.hypot(dx, dy);
        if (dist < combinedR && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          p.x = gx + nx * combinedR;
          p.y = PITCH.GOAL_HEIGHT + ny * combinedR;
          const vn = v.x * nx + v.y * ny;
          if (vn < 0) {
            v.x -= 1.82 * vn * nx;
            v.y -= 1.82 * vn * ny;
            out.hitPost = true;
            out.postSpeed = -vn;
          }
        }
      }
    }
  }

  // Swept + positional goal detection: triggers the moment the ball crosses the goal line inside the frame
  const crossHomeLine = PITCH.HALF_L + r * 0.25;
  const crossAwayLine = -(PITCH.HALF_L + r * 0.25);

  if (prevX <= crossHomeLine && p.x > crossHomeLine && Math.abs(p.x - prevX) > 0.0001) {
    const frac = clamp((crossHomeLine - prevX) / (p.x - prevX), 0, 1);
    const cz = prevZ + (p.z - prevZ) * frac;
    const cy = prevY + (p.y - prevY) * frac;
    if (Math.abs(cz) < PITCH.GOAL_HALF_W - r * 0.2 && cy < PITCH.GOAL_HEIGHT - r * 0.1) {
      out.scoredSide = 'home';
    }
  } else if (prevX >= crossAwayLine && p.x < crossAwayLine && Math.abs(p.x - prevX) > 0.0001) {
    const frac = clamp((crossAwayLine - prevX) / (p.x - prevX), 0, 1);
    const cz = prevZ + (p.z - prevZ) * frac;
    const cy = prevY + (p.y - prevY) * frac;
    if (Math.abs(cz) < PITCH.GOAL_HALF_W - r * 0.2 && cy < PITCH.GOAL_HEIGHT - r * 0.1) {
      out.scoredSide = 'away';
    }
  }

  const insideGoalMouth =
    Math.abs(p.z) < PITCH.GOAL_HALF_W - r * 0.2 && p.y < PITCH.GOAL_HEIGHT - r * 0.1;

  if (!out.scoredSide && insideGoalMouth) {
    if (p.x > crossHomeLine) {
      out.scoredSide = 'home';
    } else if (p.x < crossAwayLine) {
      out.scoredSide = 'away';
    }
  }

  // Contain ball within stadium outer apron / goal nets
  if (!out.scoredSide) {
    if (Math.abs(p.z) > PITCH.HALF_W + r) {
      out.outOfBounds = 'touchline';
    } else if (Math.abs(p.x) > PITCH.HALF_L + r && !insideGoalMouth) {
      out.outOfBounds = 'goalline';
    }
  }

  return out;
}

export interface TwoBoneIKResult {
  hipAngle: number; // flexion in sagittal plane (radians, positive = forward)
  kneeAngle: number; // flexion at knee (radians, positive = bend backward)
}

/**
 * Analytical 2-bone Inverse Kinematics (femur + tibia) in the local sagittal plane
 * using the Law of Cosines. Target (localZ = forward, localY = down from hip).
 */
export function solveTwoBoneLegIK(
  localForward: number,
  localDown: number,
  femurLen: number,
  tibiaLen: number,
  out: TwoBoneIKResult,
): TwoBoneIKResult {
  const maxReach = (femurLen + tibiaLen) * 0.996;
  const minReach = Math.abs(femurLen - tibiaLen) + 0.02;
  let dist = Math.hypot(localForward, localDown);
  if (dist > maxReach) dist = maxReach;
  if (dist < minReach) dist = minReach;

  // Law of cosines for knee interior angle
  const cosKnee = clamp(
    (femurLen * femurLen + tibiaLen * tibiaLen - dist * dist) / (2 * femurLen * tibiaLen),
    -1,
    1,
  );
  const kneeInterior = Math.acos(cosKnee);
  out.kneeAngle = Math.PI - kneeInterior; // 0 = straight, >0 = bent backward

  // Angle from straight down to target
  const targetAngle = Math.atan2(localForward, localDown);
  const cosHipOffset = clamp(
    (femurLen * femurLen + dist * dist - tibiaLen * tibiaLen) / (2 * femurLen * dist),
    -1,
    1,
  );
  const hipOffset = Math.acos(cosHipOffset);
  // Knee bends forward (positive rotation lifts thigh forward, knee flexes backward)
  out.hipAngle = targetAngle + hipOffset;
  return out;
}

export interface GoalKeeperTarget {
  x: number;
  z: number;
}

/**
 * Computes optimal goalkeeper position along the angle bisector between
 * the ball and the two goalposts, stepped forward from the goal line.
 */
export function computeGoalkeeperBisector(
  side: 'home' | 'away',
  ballX: number,
  ballZ: number,
  out: GoalKeeperTarget,
): GoalKeeperTarget {
  const goalX = side === 'home' ? -PITCH.HALF_L : PITCH.HALF_L;
  const inward = side === 'home' ? 1 : -1;

  // Vectors from ball to each goalpost
  const dx = goalX - ballX;
  const dzL = -PITCH.GOAL_HALF_W - ballZ;
  const dzR = PITCH.GOAL_HALF_W - ballZ;
  const lenL = Math.hypot(dx, dzL) || 1;
  const lenR = Math.hypot(dx, dzR) || 1;

  // Bisector direction from ball toward goal mouth
  const bx = dx / lenL + dx / lenR;
  const bz = dzL / lenL + dzR / lenR;

  const distBall = Math.hypot(ballX - goalX, ballZ);
  // Advance further when ball is outside the box, stay tight near goal line inside 6-yard box
  const stepOut = clamp(1.15 + (distBall - 8) * 0.085, 1.0, 4.8);
  out.x = goalX + inward * stepOut;

  if (Math.abs(bx) > 0.001) {
    const t = (out.x - ballX) / bx;
    out.z = clamp(ballZ + bz * t, -(PITCH.GOAL_HALF_W - 0.55), PITCH.GOAL_HALF_W - 0.55);
  } else {
    out.z = clamp(ballZ * 0.35, -2.5, 2.5);
  }
  return out;
}

/** Predicts ball Z and Y intersection when crossing a given X line (ignoring drag for fast AI read) */
export function predictBallCrossingX(
  pos: Vec3Like,
  vel: Vec3Like,
  targetX: number,
  maxTime = 1.6,
): { willCross: boolean; time: number; y: number; z: number } {
  const dx = targetX - pos.x;
  if (Math.abs(vel.x) < 0.25) return { willCross: false, time: 0, y: 0, z: 0 };
  const t = dx / vel.x;
  if (t <= 0.02 || t > maxTime) return { willCross: false, time: 0, y: 0, z: 0 };
  const y = Math.max(PITCH.BALL_RADIUS, pos.y + vel.y * t - 0.5 * PITCH.GRAVITY * t * t);
  const z = pos.z + vel.z * t;
  return { willCross: true, time: t, y, z };
}

/** Computes a natural lead-interception point on the pitch so receivers and defenders run to meet moving passes */
export function computeInterceptPoint(
  agentX: number,
  agentZ: number,
  agentSpeed: number,
  ballX: number,
  ballZ: number,
  ballVx: number,
  ballVz: number,
  out: GoalKeeperTarget,
): GoalKeeperTarget {
  const bSpeed = Math.hypot(ballVx, ballVz);
  if (bSpeed < 0.8) {
    out.x = ballX;
    out.z = ballZ;
    return out;
  }
  const dist = Math.hypot(ballX - agentX, ballZ - agentZ);
  const tEst = clamp(dist / Math.max(4.5, agentSpeed + bSpeed * 0.25), 0.08, 1.15);
  // Account for slight grass deceleration over tEst
  const decay = 1 - Math.min(0.45, tEst * 0.22);
  out.x = clamp(ballX + ballVx * tEst * decay, -PITCH.HALF_L + 1.5, PITCH.HALF_L - 1.5);
  out.z = clamp(ballZ + ballVz * tEst * decay, -PITCH.HALF_W + 1.5, PITCH.HALF_W - 1.5);
  return out;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
