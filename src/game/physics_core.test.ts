import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGoalkeeperBisector,
  predictBallCrossingX,
  solveTwoBoneLegIK,
  stepBallPhysics,
  type BallPhysicsState,
  type BallStepResult,
} from './physics_core';
import { PITCH } from './types';

function makeResult(): BallStepResult {
  return {
    bounced: false,
    bounceSpeed: 0,
    hitPost: false,
    postSpeed: 0,
    scoredSide: null,
    outOfBounds: null,
  };
}

test('ball falls under gravity and bounces at Y = BALL_RADIUS with energy loss', () => {
  const ball: BallPhysicsState = {
    pos: { x: 0, y: 2.0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    omega: { x: 0, y: 0, z: 0 },
    grounded: false,
  };
  const res = makeResult();
  let sawBounce = false;
  for (let i = 0; i < 120; i++) {
    stepBallPhysics(ball, 1 / 60, 0.3, res);
    if (res.bounced) {
      sawBounce = true;
      break;
    }
  }
  assert.equal(sawBounce, true);
  assert.ok(ball.pos.y >= PITCH.BALL_RADIUS - 1e-6);
  assert.ok(ball.vel.y > 0);
  assert.ok(ball.vel.y < Math.sqrt(2 * PITCH.GRAVITY * (2.0 - PITCH.BALL_RADIUS)));
});

test('Magnus effect curves a spinning ball laterally', () => {
  const ball: BallPhysicsState = {
    pos: { x: 0, y: 1.5, z: 0 },
    vel: { x: 24, y: 2, z: 0 },
    omega: { x: 0, y: 35, z: 0 }, // positive Y spin + forward X velocity => -Z Magnus acceleration
    grounded: false,
  };
  const res = makeResult();
  for (let i = 0; i < 20; i++) {
    stepBallPhysics(ball, 1 / 60, 0.2, res);
  }
  assert.ok(ball.pos.z < -0.1, `Expected negative Z curve from Magnus, got ${ball.pos.z}`);
});

test('wet turf produces lower rolling friction than dry turf', () => {
  const dry: BallPhysicsState = {
    pos: { x: 0, y: PITCH.BALL_RADIUS, z: 0 },
    vel: { x: 12, y: 0, z: 0 },
    omega: { x: 0, y: 0, z: 0 },
    grounded: true,
  };
  const wet: BallPhysicsState = {
    pos: { x: 0, y: PITCH.BALL_RADIUS, z: 0 },
    vel: { x: 12, y: 0, z: 0 },
    omega: { x: 0, y: 0, z: 0 },
    grounded: true,
  };
  const res = makeResult();
  for (let i = 0; i < 60; i++) {
    stepBallPhysics(dry, 1 / 60, 0.0, res);
    stepBallPhysics(wet, 1 / 60, 1.0, res);
  }
  assert.ok(wet.vel.x > dry.vel.x, `Expected wet (${wet.vel.x}) > dry (${dry.vel.x})`);
});

test('goal detection triggers when ball crosses opponent goal line inside frame', () => {
  const ball: BallPhysicsState = {
    pos: { x: PITCH.HALF_L + PITCH.BALL_RADIUS * 0.7, y: 1.1, z: 0.4 },
    vel: { x: 18, y: 0, z: 0 },
    omega: { x: 0, y: 0, z: 0 },
    grounded: false,
  };
  const res = makeResult();
  stepBallPhysics(ball, 1 / 60, 0.2, res);
  assert.equal(res.scoredSide, 'home');
});

test('two-bone analytical leg IK reproduces target distance within floating-point precision', () => {
  const femur = 0.44;
  const tibia = 0.43;
  const targetF = 0.22;
  const targetD = 0.74;
  const out = { hipAngle: 0, kneeAngle: 0 };
  solveTwoBoneLegIK(targetF, targetD, femur, tibia, out);

  // Forward kinematics verification
  const footF = femur * Math.sin(out.hipAngle) + tibia * Math.sin(out.hipAngle - out.kneeAngle);
  const footD = femur * Math.cos(out.hipAngle) + tibia * Math.cos(out.hipAngle - out.kneeAngle);
  assert.ok(Math.abs(footF - targetF) < 1e-4, `footF mismatch: ${footF} vs ${targetF}`);
  assert.ok(Math.abs(footD - targetD) < 1e-4, `footD mismatch: ${footD} vs ${targetD}`);
  assert.ok(out.kneeAngle > 0, 'knee must bend backward');
});

test('goalkeeper bisector stays centered for central shots and shifts toward wide shots', () => {
  const center = computeGoalkeeperBisector('home', -25, 0, { x: 0, z: 0 });
  assert.ok(Math.abs(center.z) < 0.05);
  assert.ok(center.x > -PITCH.HALF_L);

  const wide = computeGoalkeeperBisector('home', -35, 18, { x: 0, z: 0 });
  assert.ok(wide.z > 0.5 && wide.z < PITCH.GOAL_HALF_W);
});

test('predictBallCrossingX predicts intersection time and Z coordinate', () => {
  const pred = predictBallCrossingX({ x: 32.5, y: 1.0, z: 2.0 }, { x: 20, y: 3.0, z: -1.0 }, 52.5);
  assert.equal(pred.willCross, true);
  assert.ok(Math.abs(pred.time - 1.0) < 1e-4);
  assert.ok(Math.abs(pred.z - 1.0) < 1e-4);
});

test('high-speed shot sweeping across goal line always registers a goal', () => {
  const ball: BallPhysicsState = {
    pos: { x: PITCH.HALF_L - 0.5, y: 1.0, z: 0.2 },
    vel: { x: 42, y: 0, z: 0 },
    omega: { x: 0, y: 0, z: 0 },
    grounded: false,
  };
  const res = makeResult();
  stepBallPhysics(ball, 1 / 30, 0.2, res);
  assert.equal(res.scoredSide, 'home');
});

test('computeInterceptPoint leads the receiver ahead of a moving pass', async () => {
  const { computeInterceptPoint } = await import('./physics_core');
  const out = { x: 0, z: 0 };
  computeInterceptPoint(12, 4, 7.5, 0, 0, 18, 0, out);
  assert.ok(out.x > 0, `Expected forward lead x > 0, got ${out.x}`);
});
