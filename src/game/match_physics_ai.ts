import * as THREE from 'three';
import { AudioEngine } from './audio_engine';
import { EventBus } from './event_bus';
import {
  clamp,
  computeGoalkeeperBisector,
  computeInterceptPoint,
  damp,
  predictBallCrossingX,
  stepBallPhysics,
  wrapAngle,
  type BallPhysicsState,
  type BallStepResult,
} from './physics_core';
import { PlayerRig, type RigUpdateInput } from './player_rig';
import { getSlotNormalizedPos } from './rules';
import { StadiumEngine } from './stadium_engine';
import {
  FORMATIONS,
  PITCH,
  type ClubInfo,
  type EngineSettings,
  type GameShellState,
  type HudSnapshot,
  type MatchSummary,
  type PlayerAnimState,
  type PlayerProfile,
  type RadarEntity,
  type TacticsConfig,
  type TeamSide,
} from './types';

// Reusable scratch math objects — ZERO garbage collection inside the render loop
const _camGoalPos = new THREE.Vector3();
const _camGoalLook = new THREE.Vector3();
const _camLookCur = new THREE.Vector3(0, 0, 0);
const _proj = new THREE.Vector3();
const _spinAxis = new THREE.Vector3();
const _spinQuat = new THREE.Quaternion();
const _ballStepRes: BallStepResult = {
  bounced: false,
  bounceSpeed: 0,
  hitPost: false,
  postSpeed: 0,
  scoredSide: null,
  outOfBounds: null,
};
const _gkTarget = { x: 0, z: 0 };
const _interceptOut = { x: 0, z: 0 };

const CELEBRATION_LABELS: Record<'celebrate_arms' | 'celebrate_binoculars' | 'celebrate_mask', string> = {
  celebrate_arms: 'Brazos Cruzados',
  celebrate_binoculars: 'Prismáticos',
  celebrate_mask: 'La Máscara',
};

const CELEBRATION_CYCLE: Array<'celebrate_arms' | 'celebrate_binoculars' | 'celebrate_mask'> = [
  'celebrate_arms',
  'celebrate_binoculars',
  'celebrate_mask',
];

interface PlayerAgent {
  id: number;
  side: TeamSide;
  slotIndex: number;
  isGk: boolean;
  profile: PlayerProfile;
  rig: PlayerRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  turnRate: number;
  stamina: number; // 0..1
  state: PlayerAnimState;
  stateTime: number;
  kickCooldown: number;
  tackleTimer: number;
  tackleDirX: number;
  tackleDirZ: number;
  diveTimer: number;
  diveDir: number;
  diveHeight: number;
  impactGrimace: number;
  pointingForPass: boolean;
  lastSpeed: number;
  homeAnchorX: number;
  homeAnchorZ: number;
  aiThinkTimer: number;
  aiRunOffsetX: number;
  aiRunOffsetZ: number;
  kickLeg: 'left' | 'right';
}

export interface MatchStartPayload {
  homeClub: ClubInfo;
  awayClub: ClubInfo;
  homeRoster: PlayerProfile[];
  awayRoster: PlayerProfile[];
  tactics: TacticsConfig;
  context: 'quick' | 'career' | 'cup';
  contextFixtureId?: string;
  contextCupMatchId?: string;
}

function createBallMesh(castShadow: boolean): { mesh: THREE.Mesh; shadow: THREE.Mesh } {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle modern panel seam lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 128, 0);
    ctx.lineTo(i * 128 + 32, 128);
    ctx.lineTo(i * 128, 256);
    ctx.stroke();
  }

  // Modern royal-blue & electric-mint match ball chevrons (matches Reference Image 1!)
  const stars = [
    [64, 68], [192, 184], [320, 68], [448, 184],
  ];
  for (const [cx, cy] of stars) {
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.moveTo(cx - 46, cy);
    ctx.lineTo(cx, cy - 38);
    ctx.lineTo(cx + 46, cy);
    ctx.lineTo(cx + 20, cy + 32);
    ctx.lineTo(cx, cy + 8);
    ctx.lineTo(cx - 20, cy + 32);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#2ef296';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy + 28);
    ctx.lineTo(cx + 28, cy - 22);
    ctx.stroke();
  }

  // Small crisp match emblem
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 18px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FC 27 PRO', 256, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(PITCH.BALL_RADIUS, 24, 20),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.08 }),
  );
  mesh.castShadow = castShadow;

  const sc = document.createElement('canvas');
  sc.width = 64;
  sc.height = 64;
  const sctx = sc.getContext('2d')!;
  const grad = sctx.createRadialGradient(32, 32, 4, 32, 32, 28);
  grad.addColorStop(0, 'rgba(0,0,0,0.58)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 14).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }),
  );
  shadow.position.y = 0.018;
  return { mesh, shadow };
}

/**
 * Core 11 vs 11 Football Match Engine (Module 4):
 * - Warmup live-stadium showcase while browsing menus
 * - Active player input with pass/shoot/through power gauge, Magnus curl, sprint, jockey, tackle, switch
 * - 11v11 tactical AI (open-space offensive runs, defensive block shifting, passing lane cover, GK bisector + dive)
 * - Software-WebGL afterDraw() frame pacing & zero-GC per-frame loop
 */
export class MatchEngine {
  readonly bus = new EventBus();
  readonly stadium: StadiumEngine;
  readonly audio: AudioEngine;

  private settings: EngineSettings;
  private tactics: TacticsConfig;
  private homeClub: ClubInfo;
  private awayClub: ClubInfo;
  private matchContext: 'quick' | 'career' | 'cup' = 'quick';
  private contextFixtureId?: string;
  private contextCupMatchId?: string;

  private shellState: GameShellState = 'splash';
  private phase:
    | 'splash_juggle'
    | 'warmup'
    | 'intro_ceremony'
    | 'kickoff'
    | 'live'
    | 'corner_kick'
    | 'miss_reaction'
    | 'goal_celebration'
    | 'halftime'
    | 'fulltime' = 'splash_juggle';
  private phaseTimer = 0;

  // Set-piece & reaction state
  private cornerTeamSide: TeamSide = 'home';
  private cornerEndSign: -1 | 1 = 1;
  private cornerZSign: -1 | 1 = 1;
  private cornerTaker: PlayerAgent | null = null;
  private cornerAimNorm = 0; // -1..1
  private cornerAiTimer = 0;
  private missShooter: PlayerAgent | null = null;
  private missGoalSide: TeamSide = 'away';
  private lastShotAge = 99;

  private introStage: 'ref_walk' | 'ref_pickup' | 'ref_place' | 'none' = 'none';
  private introTimer = 0;

  private refereeRig!: PlayerRig;
  private refX = 0;
  private refZ = -10.5;
  private refYaw = 0;
  private refSpeed = 0;
  private refState: PlayerAnimState = 'idle';
  private refStateTime = 0;

  private agents: PlayerAgent[] = [];
  private activeAgent: PlayerAgent;
  private ballOwner: PlayerAgent | null = null;
  private lastTouchSide: TeamSide = 'home';
  private lastTouchAgent: PlayerAgent | null = null;
  private ownerPickupLock = 0;
  private passReceiver: PlayerAgent | null = null;
  private passTimer = 0;
  private scorerAgent: PlayerAgent | null = null;
  private activeCelebAnim: 'celebrate_arms' | 'celebrate_binoculars' | 'celebrate_mask' = 'celebrate_arms';
  private autoCelebIndex = 0;
  private jumbotronAccum = 0;

  private ball: BallPhysicsState = {
    pos: { x: 0, y: PITCH.BALL_RADIUS, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    omega: { x: 0, y: 0, z: 0 },
    grounded: true,
  };
  private ballMesh: THREE.Mesh;
  private ballShadow: THREE.Mesh;

  private homeGoals = 0;
  private awayGoals = 0;
  private homeShots = 0;
  private awayShots = 0;
  private homePossTime = 1;
  private awayPossTime = 1;
  private half: 1 | 2 = 1;
  private halfElapsedReal = 0;
  private goalBanner: HudSnapshot['goalBanner'] = null;
  private statusBanner: string | null = null;
  private kickoffSide: TeamSide = 'home';

  // Juice
  private hitstopTimer = 0;
  private camTrauma = 0;
  private excitement = 0.25;
  private warmupShotTimer = 1.6;

  // Input
  private keys = new Set<string>();
  private chargeType: 'none' | 'pass' | 'shoot' | 'through' = 'none';
  private chargeTime = 0;

  // Loop
  private frameId = 0;
  private disposed = false;
  private lastNow = 0;
  private elapsed = 0;
  private hudAccum = 0;
  private radarCallback: ((entities: RadarEntity[]) => void) | null = null;
  private radarPool: RadarEntity[] = [];

  private rigInput: RigUpdateInput = {
    dt: 0,
    elapsed: 0,
    speed: 0,
    maxSpeed: 8,
    turnRate: 0,
    decelerating: false,
    stamina: 1,
    state: 'idle',
    stateTime: 0,
    pointingForPass: false,
    impactGrimace: 0,
    lookTarget: { x: 0, y: 0.22, z: 0 },
    diveDir: 0,
    diveHeight: 0.5,
    kickLeg: 'right',
  };

  constructor(
    container: HTMLElement,
    initialSettings: EngineSettings,
    initialPayload: MatchStartPayload,
  ) {
    this.settings = { ...initialSettings };
    this.tactics = { ...initialPayload.tactics, lineupIds: [...initialPayload.tactics.lineupIds] };
    this.homeClub = initialPayload.homeClub;
    this.awayClub = initialPayload.awayClub;

    this.stadium = new StadiumEngine(container, this.settings);
    this.audio = new AudioEngine(this.bus, this.settings);
    this.stadium.setMatchBranding(
      this.homeClub.name,
      this.awayClub.name,
      this.homeClub.primaryColor,
      this.awayClub.primaryColor,
    );

    const ballObj = createBallMesh(!this.stadium.isSoftwareGl);
    this.ballMesh = ballObj.mesh;
    this.ballShadow = ballObj.shadow;
    this.stadium.scene.add(this.ballMesh);
    this.stadium.scene.add(this.ballShadow);

    // Spawn all 22 hierarchical PlayerRigs once
    let id = 0;
    for (let i = 0; i < 11; i++) {
      const prof = initialPayload.homeRoster[i];
      const rig = new PlayerRig({
        profile: { ...prof },
        side: 'home',
        primaryColor: this.homeClub.primaryColor,
        secondaryColor: this.homeClub.secondaryColor,
        gkColor: this.homeClub.gkColor,
        castShadow: !this.stadium.isSoftwareGl,
      });
      this.stadium.scene.add(rig.root);
      this.agents.push(this.createAgent(id++, 'home', i, prof, rig));
    }
    for (let i = 0; i < 11; i++) {
      const prof = initialPayload.awayRoster[i];
      const rig = new PlayerRig({
        profile: { ...prof },
        side: 'away',
        primaryColor: this.awayClub.primaryColor,
        secondaryColor: this.awayClub.secondaryColor,
        gkColor: this.awayClub.gkColor,
        castShadow: !this.stadium.isSoftwareGl,
      });
      this.stadium.scene.add(rig.root);
      this.agents.push(this.createAgent(id++, 'away', i, prof, rig));
    }

    // Spawn Referee 3D rig (black + neon mint accent kit with silver whistle)
    this.refereeRig = new PlayerRig({
      profile: {
        id: 'ref-main',
        name: 'Árbitro Principal',
        shortName: 'Árbitro',
        number: 0,
        position: 'MC',
        nationality: 'INT',
        age: 34,
        ovr: 90,
        valueM: 0,
        skinTone: '#d9a47f',
        hairColor: '#1a1412',
        height: 1.83,
        stats: { pac: 80, sho: 50, pas: 80, dri: 70, def: 70, phy: 82 },
      },
      side: 'home',
      primaryColor: '#0c1118',
      secondaryColor: '#2ef296',
      gkColor: '#0c1118',
      castShadow: !this.stadium.isSoftwareGl,
      isReferee: true,
    });
    this.refereeRig.root.visible = false;
    this.stadium.scene.add(this.refereeRig.root);

    // Pre-allocate radar entity array (22 players + 1 ball)
    for (let i = 0; i < 23; i++) {
      this.radarPool.push({ x: 0, z: 0, side: i === 22 ? 'ball' : i < 11 ? 'home' : 'away' });
    }

    this.activeAgent = this.agents[9]; // Striker
    this.activeAgent.rig.setActiveIndicator(false, true);
    this.enterSplashJuggle();
    this.bindEvents();

    this.lastNow = performance.now();
    this.tick();
  }

  private createAgent(
    id: number,
    side: TeamSide,
    slotIndex: number,
    profile: PlayerProfile,
    rig: PlayerRig,
  ): PlayerAgent {
    return {
      id,
      side,
      slotIndex,
      isGk: slotIndex === 0,
      profile,
      rig,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      yaw: side === 'home' ? Math.PI / 2 : -Math.PI / 2,
      turnRate: 0,
      stamina: 1,
      state: 'idle',
      stateTime: 0,
      kickCooldown: 0,
      tackleTimer: 0,
      tackleDirX: 1,
      tackleDirZ: 0,
      diveTimer: 0,
      diveDir: 0,
      diveHeight: 0.5,
      impactGrimace: 0,
      pointingForPass: false,
      lastSpeed: 0,
      homeAnchorX: 0,
      homeAnchorZ: 0,
      aiThinkTimer: Math.random() * 0.6,
      aiRunOffsetX: 0,
      aiRunOffsetZ: 0,
      kickLeg: 'right',
    };
  }

  setRadarCallback(cb: ((entities: RadarEntity[]) => void) | null): void {
    this.radarCallback = cb;
  }

  updateSettings(next: EngineSettings): void {
    this.settings = { ...next };
    this.stadium.applySettings(this.settings);
    this.bus.emit('settings_changed', this.settings);
  }

  updateTactics(next: TacticsConfig): void {
    this.tactics = { ...next, lineupIds: [...next.lineupIds], customOffsets: { ...next.customOffsets } };
    this.refreshAnchors();
  }

  private enterSplashJuggle(): void {
    this.shellState = 'splash';
    this.phase = 'splash_juggle';
    this.introStage = 'none';
    this.goalBanner = null;
    this.statusBanner = null;
    this.ballOwner = null;
    this.refereeRig.root.visible = false;
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      a.rig.root.visible = i === 9;
      a.rig.setActiveIndicator(false, true);
      if (i === 9) {
        a.x = 0;
        a.z = 0;
        a.vx = 0;
        a.vz = 0;
        a.yaw = 0.22;
        a.state = 'juggle';
        a.stateTime = 0;
      }
    }
    this.ball.pos.x = 0.1;
    this.ball.pos.y = 0.44;
    this.ball.pos.z = 0.56;
    this.ball.vel.x = 0;
    this.ball.vel.y = 0;
    this.ball.vel.z = 0;
    this.stadium.camera.fov = 42;
    this.stadium.camera.updateProjectionMatrix();
    this.stadium.camera.position.set(1.9, 1.62, 5.15);
    _camLookCur.set(0, 0.92, 0.1);
    this.stadium.camera.lookAt(_camLookCur);
  }

  enterMenuMode(): void {
    this.audio.unlock();
    this.setShellState('title');
  }

  setShellState(next: GameShellState): void {
    this.shellState = next;
    this.audio.setPaused(next === 'paused');
    if (next !== 'playing') {
      this.keys.clear();
      this.chargeType = 'none';
      this.chargeTime = 0;
    }
    if (next === 'splash') {
      this.enterSplashJuggle();
    } else if (next === 'title') {
      this.phase = 'warmup';
      this.introStage = 'none';
      this.goalBanner = null;
      this.statusBanner = null;
      this.refereeRig.root.visible = false;
      for (const a of this.agents) a.rig.root.visible = true;
      this.activeAgent.rig.setActiveIndicator(false, true);
      this.placeWarmupPositions();
    }
  }

  skipIntro(): void {
    if (this.phase !== 'intro_ceremony') return;
    this.audio.unlock();
    this.introStage = 'none';
    this.statusBanner = 'SAQUE INICIAL';
    this.resetForKickoff('home');
    this.stadium.camera.position.set(0, 25, 38);
    _camLookCur.set(0, 0, 0);
    this.stadium.camera.lookAt(_camLookCur);
    this.emitHud();
  }

  /** Starts a cinematic low-angle corner kick matching Reference Image 1 */
  triggerCornerKick(attackingSide: TeamSide, zSign: -1 | 1): void {
    this.phase = 'corner_kick';
    this.phaseTimer = 0;
    this.cornerTeamSide = attackingSide;
    this.cornerEndSign = attackingSide === 'home' ? 1 : -1;
    this.cornerZSign = zSign;
    this.cornerAimNorm = 0;
    this.cornerAiTimer = 1.45;
    this.ballOwner = null;
    this.passReceiver = null;
    this.passTimer = 0;
    this.keys.clear();
    this.chargeType = 'none';
    this.chargeTime = 0;

    const endX = this.cornerEndSign * PITCH.HALF_L;
    const bx = endX - this.cornerEndSign * 0.54;
    const bz = this.cornerZSign * (PITCH.HALF_W - 0.54);
    this.ball.pos.x = bx;
    this.ball.pos.y = PITCH.BALL_RADIUS;
    this.ball.pos.z = bz;
    this.ball.vel.x = 0;
    this.ball.vel.y = 0;
    this.ball.vel.z = 0;
    this.ball.omega.x = 0;
    this.ball.omega.y = 0;
    this.ball.omega.z = 0;

    const atkStart = attackingSide === 'home' ? 0 : 11;
    const defStart = attackingSide === 'home' ? 11 : 0;
    const taker = this.agents[atkStart + 8]; // winger / specialist
    this.cornerTaker = taker;
    // Stand cleanly to the left of the ball inside the pitch looking into the crowded box (Reference Image 1)
    taker.x = bx - this.cornerEndSign * 1.15;
    taker.z = bz - this.cornerZSign * 0.95;
    taker.vx = 0;
    taker.vz = 0;
    taker.yaw = Math.atan2(endX - this.cornerEndSign * 11 - taker.x, -taker.z);
    taker.state = 'corner_ready';
    taker.stateTime = 0;

    if (attackingSide === 'home') {
      this.setActiveAgent(taker);
    }
    // Keep cinematic corner kick view free of glowing UI selection ring/chevron
    taker.rig.setActiveIndicator(false, true);

    // Attackers crowd the penalty box & 6-yard arc
    const boxSpots = [
      [8.5, -5.2], [9.8, 0.2], [11.0, 5.4], [14.5, -2.5], [14.2, 3.8], [6.8, -1.8],
    ];
    let bIdx = 0;
    for (let i = 1; i < 11; i++) {
      const a = this.agents[atkStart + i];
      if (a === taker) continue;
      if (bIdx < boxSpots.length) {
        a.x = endX - this.cornerEndSign * boxSpots[bIdx][0];
        a.z = boxSpots[bIdx][1] * -this.cornerZSign;
        bIdx++;
      } else {
        a.x = endX - this.cornerEndSign * (24 + bIdx * 1.4);
        a.z = (bIdx - 7.5) * 6;
      }
      a.vx = 0;
      a.vz = 0;
      a.yaw = Math.atan2(bx - a.x, bz - a.z);
      a.state = 'idle';
    }

    // Defending GK on line, defenders marking attackers tightly
    const gk = this.agents[defStart];
    gk.x = endX - this.cornerEndSign * 0.9;
    gk.z = 0;
    gk.vx = 0;
    gk.vz = 0;
    gk.yaw = Math.atan2(bx - gk.x, bz - gk.z);
    gk.state = 'jockey';

    for (let i = 1; i < 11; i++) {
      const d = this.agents[defStart + i];
      if (i <= boxSpots.length) {
        d.x = endX - this.cornerEndSign * (boxSpots[i - 1][0] - 1.15);
        d.z = boxSpots[i - 1][1] * -this.cornerZSign + this.cornerZSign * 0.65;
      } else {
        d.x = endX - this.cornerEndSign * (17 + (i - 6) * 2.5);
        d.z = (i - 8.5) * 5.2;
      }
      d.vx = 0;
      d.vz = 0;
      d.yaw = Math.atan2(bx - d.x, bz - d.z);
      d.state = 'jockey';
    }

    // Referee clearly signaling corner from edge of penalty box
    this.refereeRig.root.visible = true;
    this.refX = endX - this.cornerEndSign * 17.5;
    this.refZ = -this.cornerZSign * 8.5;
    this.refYaw = Math.atan2(bx - this.refX, bz - this.refZ);
    this.refState = 'ref_signal';
    this.refSpeed = 0;
    this.refStateTime = 0;

    // Snap low broadcast camera looking straight through the ball into the penalty box (flag clear on right!)
    const camX = bx + this.cornerEndSign * 0.92;
    const camZ = bz + this.cornerZSign * 3.15;
    this.stadium.camera.fov = 52;
    this.stadium.camera.updateProjectionMatrix();
    this.stadium.camera.position.set(camX, 1.05, camZ);
    _camLookCur.set(endX - this.cornerEndSign * 8.5, 1.15, this.cornerZSign * 6.0);
    this.stadium.camera.lookAt(_camLookCur);

    this.statusBanner = 'TIRO DE ESQUINA';
    this.syncBallVisuals(0.016);
    this.updateRigs(0.016);
    this.stadium.render();
    this.bus.emit('whistle', { kind: 'foul' });
    this.emitHud();
  }

  private executeCornerKick(kind: 'short' | 'driven' | 'lob'): void {
    if (this.phase !== 'corner_kick' || !this.cornerTaker) return;
    const taker = this.cornerTaker;
    const endX = this.cornerEndSign * PITCH.HALF_L;
    const targetX = kind === 'short' ? endX - this.cornerEndSign * 10.5 : endX - this.cornerEndSign * (7.5 + this.cornerAimNorm * 4.5);
    const targetZ = kind === 'short' ? this.cornerZSign * (PITCH.HALF_W - 6.5) : -this.cornerZSign * (1.2 - this.cornerAimNorm * 5.2);
    const dx = targetX - this.ball.pos.x;
    const dz = targetZ - this.ball.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const speed = kind === 'short' ? 16 : kind === 'lob' ? 20.5 : 25.5;
    const loft = kind === 'short' ? 0.5 : kind === 'lob' ? 9.8 : 6.8;
    const spin = this.cornerZSign * this.cornerEndSign * (kind === 'short' ? 0 : -24);

    // Pick attacker closest to target to make an aggressive run onto the ball
    const atkStart = this.cornerTeamSide === 'home' ? 0 : 11;
    let runner: PlayerAgent | null = null;
    let bestD = Infinity;
    for (let i = 1; i < 11; i++) {
      const m = this.agents[atkStart + i];
      if (m === taker) continue;
      const d = Math.hypot(m.x - targetX, m.z - targetZ);
      if (d < bestD) {
        bestD = d;
        runner = m;
      }
    }

    this.phase = 'live';
    this.statusBanner = null;
    this.refState = 'idle';
    this.kickBall(taker, (dx / dist) * speed, loft, (dz / dist) * speed, spin, true, runner);
    if (this.cornerTeamSide === 'home' && runner && !runner.isGk) {
      this.setActiveAgent(runner);
    }
    this.emitHud();
  }

  private triggerMissReaction(shooter: PlayerAgent, defendingGoalSide: TeamSide): void {
    this.phase = 'miss_reaction';
    this.phaseTimer = 2.3;
    this.missShooter = shooter;
    this.missGoalSide = defendingGoalSide;
    this.ballOwner = null;
    this.passReceiver = null;
    this.passTimer = 0;
    this.keys.clear();
    this.chargeType = 'none';
    this.chargeTime = 0;

    shooter.vx = 0;
    shooter.vz = 0;
    shooter.state = 'miss_reaction';
    shooter.stateTime = 0;

    this.refereeRig.root.visible = true;
    this.refState = 'ref_signal';
    this.refStateTime = 0;
    this.refSpeed = 0;

    this.statusBanner = '¡CASI! SAQUE DE PORTERÍA';
    this.bus.emit('miss_gasp', { closeness: 0.92 });
    this.emitHud();
  }

  private startGoalKick(gkSide: TeamSide): void {
    this.phase = 'live';
    this.statusBanner = null;
    this.refState = 'idle';
    const gkIdx = gkSide === 'home' ? 0 : 11;
    const gk = this.agents[gkIdx];
    const gx = gkSide === 'home' ? -PITCH.HALF_L + 5.5 : PITCH.HALF_L - 5.5;
    gk.x = gx;
    gk.z = 0;
    gk.vx = 0;
    gk.vz = 0;
    gk.yaw = gkSide === 'home' ? Math.PI / 2 : -Math.PI / 2;
    this.ball.pos.x = gx + (gkSide === 'home' ? 0.65 : -0.65);
    this.ball.pos.y = PITCH.BALL_RADIUS;
    this.ball.pos.z = 0;
    this.ball.vel.x = 0;
    this.ball.vel.y = 0;
    this.ball.vel.z = 0;
    this.ball.omega.x = 0;
    this.ball.omega.y = 0;
    this.ball.omega.z = 0;
    this.ballOwner = gk;
    gk.aiThinkTimer = 0.55;
    this.ownerPickupLock = 0.3;
    this.emitHud();
  }

  resumeSecondHalf(): void {
    this.audio.unlock();
    this.half = 2;
    this.halfElapsedReal = 0;
    this.shellState = 'playing';
    this.audio.setPaused(false);
    this.statusBanner = 'SEGUNDA PARTE';
    this.resetForKickoff('away');
    this.stadium.camera.position.set(0, 25, 38);
    _camLookCur.set(0, 0, 0);
    this.stadium.camera.lookAt(_camLookCur);
    this.emitHud();
  }

  startMatch(payload: MatchStartPayload, skipCeremony = false): void {
    this.audio.unlock();
    this.homeClub = payload.homeClub;
    this.awayClub = payload.awayClub;
    this.tactics = {
      ...payload.tactics,
      lineupIds: [...payload.tactics.lineupIds],
      customOffsets: { ...payload.tactics.customOffsets },
    };
    this.matchContext = payload.context;
    this.contextFixtureId = payload.contextFixtureId;
    this.contextCupMatchId = payload.contextCupMatchId;

    this.stadium.setMatchBranding(
      this.homeClub.name,
      this.awayClub.name,
      this.homeClub.primaryColor,
      this.awayClub.primaryColor,
    );

    for (let i = 0; i < 11; i++) {
      const hp = payload.homeRoster[i];
      this.agents[i].profile = hp;
      this.agents[i].rig.setKit(hp, this.homeClub.primaryColor, this.homeClub.secondaryColor, this.homeClub.gkColor);
      this.agents[i].rig.root.visible = true;
      this.agents[i].stamina = 1;

      const ap = payload.awayRoster[i];
      this.agents[11 + i].profile = ap;
      this.agents[11 + i].rig.setKit(ap, this.awayClub.primaryColor, this.awayClub.secondaryColor, this.awayClub.gkColor);
      this.agents[11 + i].rig.root.visible = true;
      this.agents[11 + i].stamina = 1;
    }

    this.homeGoals = 0;
    this.awayGoals = 0;
    this.homeShots = 0;
    this.awayShots = 0;
    this.homePossTime = 1;
    this.awayPossTime = 1;
    this.half = 1;
    this.halfElapsedReal = 0;
    this.goalBanner = null;
    this.scorerAgent = null;
    this.passReceiver = null;
    this.passTimer = 0;
    this.kickoffSide = 'home';
    this.shellState = 'playing';
    this.audio.setPaused(false);
    this.keys.clear();
    this.chargeType = 'none';
    this.chargeTime = 0;

    if (skipCeremony) {
      this.introStage = 'none';
      this.statusBanner = 'SAQUE INICIAL';
      this.resetForKickoff('home');
      this.stadium.camera.position.set(0, 25, 38);
      _camLookCur.set(0, 0, 0);
      this.stadium.camera.lookAt(_camLookCur);
    } else {
      this.beginIntroCeremony();
    }
    this.stadium.updateJumbotron(this.homeClub.shortName, this.awayClub.shortName, 0, 0, "00'");
    this.emitHud();
  }

  private beginIntroCeremony(): void {
    this.refreshAnchors();
    this.phase = 'intro_ceremony';
    this.introStage = 'ref_walk';
    this.introTimer = 0;
    this.statusBanner = null;
    this.ballOwner = null;
    this.ball.pos.x = 0;
    this.ball.pos.y = PITCH.BALL_RADIUS;
    this.ball.pos.z = 0;
    this.ball.vel.x = 0;
    this.ball.vel.y = 0;
    this.ball.vel.z = 0;
    this.ball.omega.x = 0;
    this.ball.omega.y = 0;
    this.ball.omega.z = 0;

    for (const a of this.agents) {
      const sign = a.side === 'home' ? -1 : 1;
      let kx = a.homeAnchorX;
      if (a.side === 'home' && kx > -2.5) kx = -2.5 - (10 - a.slotIndex) * 0.4;
      if (a.side === 'away' && kx < 2.5) kx = 2.5 + (10 - a.slotIndex) * 0.4;
      let kz = a.homeAnchorZ;
      if (Math.hypot(kx, kz) < PITCH.CENTER_CIRCLE_R + 0.6 && a.slotIndex !== 9 && a.slotIndex !== 10) {
        kx = sign * (PITCH.CENTER_CIRCLE_R + 1.4);
      }
      a.x = kx;
      a.z = kz;
      a.vx = 0;
      a.vz = 0;
      a.yaw = a.side === 'home' ? Math.PI / 2 : -Math.PI / 2;
      a.state = 'idle';
      a.stateTime = 0;
      a.rig.setActiveIndicator(false, true);
    }

    this.refX = 0;
    this.refZ = -10.5;
    this.refYaw = 0;
    this.refSpeed = 3.2;
    this.refState = 'jog';
    this.refStateTime = 0;
    this.refereeRig.root.visible = true;

    this.stadium.camera.position.set(11, 6.2, 16);
    _camLookCur.set(0, 1.0, -2);
    this.stadium.camera.lookAt(_camLookCur);
  }

  /** Programmatic touch/mobile or button action trigger */
  triggerAction(action: 'pass' | 'shoot' | 'through' | 'tackle' | 'switch'): void {
    if (this.shellState !== 'playing') return;
    this.audio.unlock();
    if (this.phase === 'corner_kick' && this.cornerTeamSide === 'home') {
      this.executeCornerKick(action === 'pass' ? 'short' : action === 'through' ? 'lob' : 'driven');
      return;
    }
    if (this.phase !== 'live' && this.phase !== 'kickoff') return;
    if (action === 'switch') {
      this.switchActivePlayer();
    } else if (action === 'tackle') {
      this.performTackle(this.activeAgent);
    } else {
      this.executeUserKick(action, 0.58);
    }
  }

  private refreshAnchors(): void {
    const awayForm = FORMATIONS['4-3-3'];
    for (const a of this.agents) {
      if (a.side === 'home') {
        const np = getSlotNormalizedPos(this.tactics.formation, a.slotIndex, this.tactics);
        a.homeAnchorX = -PITCH.HALF_L + np.nx * PITCH.LENGTH;
        a.homeAnchorZ = -PITCH.HALF_W + np.nz * PITCH.WIDTH;
      } else {
        const s = awayForm[a.slotIndex];
        a.homeAnchorX = PITCH.HALF_L - s.nx * PITCH.LENGTH;
        a.homeAnchorZ = -PITCH.HALF_W + (1 - s.nz) * PITCH.WIDTH;
      }
    }
  }

  private resetForKickoff(side: TeamSide): void {
    this.refreshAnchors();
    this.ball.pos.x = 0;
    this.ball.pos.y = PITCH.BALL_RADIUS;
    this.ball.pos.z = 0;
    this.ball.vel.x = 0;
    this.ball.vel.y = 0;
    this.ball.vel.z = 0;
    this.ball.omega.x = 0;
    this.ball.omega.y = 0;
    this.ball.omega.z = 0;
    this.ballOwner = null;
    this.ownerPickupLock = 0.2;

    for (const a of this.agents) {
      const sign = a.side === 'home' ? -1 : 1;
      // Keep every player strictly inside their own half for kickoff
      let kx = a.homeAnchorX;
      if (a.side === 'home' && kx > -2.5) kx = -2.5 - (10 - a.slotIndex) * 0.4;
      if (a.side === 'away' && kx < 2.5) kx = 2.5 + (10 - a.slotIndex) * 0.4;
      let kz = a.homeAnchorZ;
      if (Math.hypot(kx, kz) < PITCH.CENTER_CIRCLE_R + 0.5 && a.slotIndex !== 9 && a.slotIndex !== 10) {
        kx = sign * (PITCH.CENTER_CIRCLE_R + 1.2);
      }
      a.x = kx;
      a.z = kz;
      a.vx = 0;
      a.vz = 0;
      a.yaw = a.side === 'home' ? Math.PI / 2 : -Math.PI / 2;
      a.state = 'idle';
      a.stateTime = 0;
      a.tackleTimer = 0;
      a.diveTimer = 0;
    }

    // Place kickoff taker at center spot
    const taker = side === 'home' ? this.agents[9] : this.agents[11 + 9];
    taker.x = side === 'home' ? -0.9 : 0.9;
    taker.z = 0;

    // Place referee neatly clear of center circle during live match
    this.refereeRig.root.visible = true;
    this.refX = 0;
    this.refZ = -12;
    this.refYaw = 0;
    this.refState = 'idle';
    this.refSpeed = 0;

    this.setActiveAgent(this.agents[9]);
    this.phase = 'kickoff';
    this.phaseTimer = 0.65;
    this.bus.emit('whistle', { kind: 'kickoff' });
  }

  private placeWarmupPositions(): void {
    this.refreshAnchors();
    for (const a of this.agents) {
      a.x = a.homeAnchorX * 0.72 + (a.side === 'home' ? -4 : 4);
      a.z = a.homeAnchorZ * 0.8;
      a.vx = 0;
      a.vz = 0;
      a.state = 'jog';
      a.stamina = 0.92;
      a.tackleTimer = 0;
      a.diveTimer = 0;
    }
    // Stage a lively free-kick warmup arc in the center-right zone
    this.agents[9].x = 24;
    this.agents[9].z = 5;
    this.agents[11].x = PITCH.HALF_L - 1.8;
    this.agents[11].z = 0;
    this.ball.pos.x = 25.2;
    this.ball.pos.y = PITCH.BALL_RADIUS;
    this.ball.pos.z = 4.6;
    this.ball.vel.x = 0;
    this.ball.vel.y = 0;
    this.ball.vel.z = 0;
    this.ball.omega.y = 0;
    this.ballOwner = null;
    this.warmupShotTimer = 1.2;
  }

  private setActiveAgent(agent: PlayerAgent): void {
    if (this.activeAgent !== agent) {
      this.activeAgent.rig.setActiveIndicator(false, true);
      this.activeAgent = agent;
    }
    this.activeAgent.rig.setActiveIndicator(this.shellState === 'playing', true);
  }

  private switchActivePlayer(): void {
    let best: PlayerAgent | null = null;
    let bestDist = Infinity;
    // Predictive ball position 0.35s ahead
    const px = this.ball.pos.x + this.ball.vel.x * 0.35;
    const pz = this.ball.pos.z + this.ball.vel.z * 0.35;
    for (let i = 0; i < 11; i++) {
      const a = this.agents[i];
      if (a === this.activeAgent || a.isGk) continue;
      const d = Math.hypot(a.x - px, a.z - pz);
      if (d < bestDist) {
        bestDist = d;
        best = a;
      }
    }
    if (best) this.setActiveAgent(best);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
  }

  private onBlur = (): void => {
    this.keys.clear();
    this.chargeType = 'none';
    this.chargeTime = 0;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code) && this.shellState === 'playing') {
      e.preventDefault();
    }
    if (this.keys.has(code)) return;
    this.keys.add(code);

    if (this.shellState !== 'playing') return;
    this.audio.unlock();

    // Corner kick controls: Z = short pass, Space = driven cross, E = lobbed far post
    if (this.phase === 'corner_kick' && this.cornerTeamSide === 'home') {
      if (code === 'KeyZ' || code === 'KeyJ') {
        this.executeCornerKick('short');
      } else if (code === 'Space' || code === 'KeyK' || code === 'KeyL' || code === 'KeyF') {
        this.executeCornerKick('driven');
      } else if (code === 'KeyE' || code === 'KeyI') {
        this.executeCornerKick('lob');
      }
      return;
    }

    if (this.phase === 'miss_reaction' && (code === 'Space' || code === 'Enter' || code === 'KeyZ')) {
      this.startGoalKick(this.missGoalSide);
      return;
    }

    if (code === 'KeyQ') {
      this.switchActivePlayer();
    } else if (code === 'KeyX') {
      this.performTackle(this.activeAgent);
    } else if (code === 'KeyZ' || code === 'KeyJ') {
      // Z = Pass!
      if (this.ballOwner === this.activeAgent || this.canOneTouch(this.activeAgent)) {
        this.chargeType = 'pass';
        this.chargeTime = 0.08;
      } else {
        this.performTackle(this.activeAgent);
      }
    } else if (code === 'Space' || code === 'KeyK' || code === 'KeyL' || code === 'KeyF') {
      // Space = Shoot with curl!
      if (this.ballOwner === this.activeAgent || this.canOneTouch(this.activeAgent)) {
        this.chargeType = 'shoot';
        this.chargeTime = 0.1;
      }
    } else if (code === 'KeyE' || code === 'KeyI') {
      if (this.ballOwner === this.activeAgent || this.canOneTouch(this.activeAgent)) {
        this.chargeType = 'through';
        this.chargeTime = 0.1;
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keys.delete(code);
    if (this.shellState !== 'playing') return;

    if ((code === 'KeyZ' || code === 'KeyJ') && this.chargeType === 'pass') {
      this.executeUserKick('pass', clamp(this.chargeTime / 0.85, 0.25, 1));
      this.chargeType = 'none';
      this.chargeTime = 0;
    } else if ((code === 'Space' || code === 'KeyK' || code === 'KeyL' || code === 'KeyF') && this.chargeType === 'shoot') {
      this.executeUserKick('shoot', clamp(this.chargeTime / 0.9, 0.3, 1));
      this.chargeType = 'none';
      this.chargeTime = 0;
    } else if ((code === 'KeyE' || code === 'KeyI') && this.chargeType === 'through') {
      this.executeUserKick('through', clamp(this.chargeTime / 0.85, 0.3, 1));
      this.chargeType = 'none';
      this.chargeTime = 0;
    }
  };

  private canOneTouch(a: PlayerAgent): boolean {
    return (
      a.kickCooldown <= 0 &&
      Math.hypot(this.ball.pos.x - a.x, this.ball.pos.z - a.z) < 1.65 &&
      this.ball.pos.y < 1.25
    );
  }

  private getMoveInput(): { ix: number; iz: number } {
    let ix = 0;
    let iz = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz += 1;

    // In Pro camera (behind home attacking +X), remap so W moves toward +X (goal)
    if (this.settings.cameraMode === 'pro') {
      const rx = -iz;
      const rz = ix;
      ix = rx;
      iz = rz;
    }

    const len = Math.hypot(ix, iz);
    if (len > 1) {
      ix /= len;
      iz /= len;
    }
    return { ix, iz };
  }

  private executeUserKick(type: 'pass' | 'shoot' | 'through', power: number): void {
    const a = this.activeAgent;
    if (this.ballOwner !== a && !this.canOneTouch(a)) return;
    if (this.phase === 'kickoff') {
      this.phase = 'live';
      this.statusBanner = null;
    }

    const { ix, iz } = this.getMoveInput();
    const hasDir = Math.hypot(ix, iz) > 0.15;
    let dirX = hasDir ? ix : Math.sin(a.yaw);
    let dirZ = hasDir ? iz : Math.cos(a.yaw);

    if (type === 'pass' || type === 'through') {
      // Assisted teammate targeting favoring nearest open outfield teammate
      let mate = this.findBestPassTarget(a, dirX, dirZ, type === 'through');
      if (!mate) {
        // Fallback: closest outfield teammate within 32m so a pass from midfield never sails to the goalkeeper
        let bestD = 32;
        const start = a.side === 'home' ? 0 : 11;
        for (let i = start; i < start + 11; i++) {
          const cand = this.agents[i];
          if (cand === a || cand.isGk) continue;
          const d = Math.hypot(cand.x - a.x, cand.z - a.z);
          if (d >= 2 && d < bestD) {
            bestD = d;
            mate = cand;
          }
        }
      }
      if (mate) {
        const lead = type === 'through' ? 5.2 + power * 4.5 : 0.85;
        const tx = mate.x + (mate.side === 'home' ? lead : -lead) * (type === 'through' ? 0.6 : 0.1) + mate.vx * 0.22;
        const tz = mate.z + mate.vz * 0.22;
        const d = Math.hypot(tx - a.x, tz - a.z) || 1;
        dirX = (tx - a.x) / d;
        dirZ = (tz - a.z) / d;
        const speed = clamp(12 + d * 0.44 + power * 7, 13, 27);
        const loft = type === 'through' ? 1.8 + power * 2.2 : 0.28 + power * 0.45;
        this.kickBall(a, dirX * speed, loft, dirZ * speed, 0, true, mate);
        if (!mate.isGk) this.setActiveAgent(mate);
        return;
      }
      const sp = 14 + power * 10;
      this.kickBall(a, dirX * sp, type === 'through' ? 2.6 : 0.35, dirZ * sp, 0, true, null);
      return;
    }

    // Shoot: blend player aim toward the opponent goal mouth + apply Magnus curl from lateral input
    const goalX = PITCH.HALF_L;
    const goalZ = clamp(hasDir ? iz * 3.1 : (Math.random() - 0.5) * 4.4, -3.15, 3.15);
    const toGx = goalX - a.x;
    const toGz = goalZ - a.z;
    const gLen = Math.hypot(toGx, toGz) || 1;
    const bx = toGx / gLen;
    const bz = toGz / gLen;

    const assist = hasDir ? 0.72 : 1.0;
    let fx = bx * assist + dirX * (1 - assist);
    let fz = bz * assist + dirZ * (1 - assist);
    const fLen = Math.hypot(fx, fz) || 1;
    fx /= fLen;
    fz /= fLen;

    const shoFactor = 0.85 + (a.profile.stats.sho / 100) * 0.25;
    const speed = (22 + power * 15) * shoFactor;
    const loft = 2.6 + power * 5.8;
    // Finesse Magnus spin curves toward far corner
    const spinY = (a.z > 0 ? 1 : -1) * (18 + power * 24) * (hasDir ? 1 : 0.65);
    this.kickBall(a, fx * speed, loft, fz * speed, spinY, false);
  }

  private kickBall(
    a: PlayerAgent,
    vx: number,
    vy: number,
    vz: number,
    spinY: number,
    isPass: boolean,
    targetMate: PlayerAgent | null = null,
  ): void {
    this.ballOwner = null;
    this.ownerPickupLock = 0.16;
    this.lastTouchSide = a.side;
    this.lastTouchAgent = a;
    if (isPass && targetMate) {
      this.passReceiver = targetMate;
      this.passTimer = 1.9;
    } else {
      this.passReceiver = null;
      this.passTimer = 0;
    }
    a.kickCooldown = 0.26;
    a.state = 'kick';
    a.stateTime = 0;
    a.yaw = Math.atan2(vx, vz);

    this.ball.vel.x = vx;
    this.ball.vel.y = vy;
    this.ball.vel.z = vz;
    this.ball.omega.y = spinY;
    this.ball.omega.x = (Math.random() - 0.5) * 6;
    this.ball.omega.z = (Math.random() - 0.5) * 6;
    this.ball.grounded = vy < 0.2;

    const speed = Math.hypot(vx, vy, vz);
    const power = clamp(speed / 36, 0.2, 1);
    if (!isPass && speed > 14) {
      this.lastShotAge = 0;
      if (a.side === 'home') this.homeShots++;
      else this.awayShots++;
      this.hitstopTimer = power > 0.72 ? 0.035 : 0;
      this.camTrauma = Math.min(1, this.camTrauma + power * 0.35);
    }

    // Turf dust burst from object pool
    this.stadium.particles.burst(
      this.ball.pos.x,
      0.12,
      this.ball.pos.z,
      isPass ? 5 : 14,
      isPass ? 2.5 : 5.2,
      0x4d7c0f,
      0.7,
      0.75,
    );
    this.bus.emit('kick', { power, isPass, isSpin: Math.abs(spinY) > 10 });
  }

  private performTackle(a: PlayerAgent): void {
    if (a.tackleTimer > 0 || a.isGk) return;
    a.tackleTimer = 0.52;
    a.tackleDirX = Math.sin(a.yaw);
    a.tackleDirZ = Math.cos(a.yaw);
    a.state = 'tackle';
    a.stateTime = 0;
    a.stamina = Math.max(0.05, a.stamina - 0.06);
    this.stadium.particles.burst(a.x, 0.1, a.z, 8, 3.2, 0x365314, 0.5, 0.8);
    this.bus.emit('tackle', { hit: false });
  }

  private findBestPassTarget(
    passer: PlayerAgent,
    dirX: number,
    dirZ: number,
    preferForward: boolean,
  ): PlayerAgent | null {
    const start = passer.side === 'home' ? 0 : 11;
    let best: PlayerAgent | null = null;
    let bestScore = -Infinity;
    const attackSign = passer.side === 'home' ? 1 : -1;

    for (let i = start; i < start + 11; i++) {
      const m = this.agents[i];
      if (m === passer) continue;
      // Never target the goalkeeper on passes unless the passer is deep inside their own penalty box
      const passerOwnGoalDist = passer.side === 'home' ? passer.x + PITCH.HALF_L : PITCH.HALF_L - passer.x;
      if (m.isGk && (preferForward || passerOwnGoalDist > 16.5)) continue;
      const dx = m.x - passer.x;
      const dz = m.z - passer.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 3.2 || dist > 44) continue;
      const align = (dx * dirX + dz * dirZ) / dist;
      if (align < -0.15) continue;
      // Strongly prefer the nearest teammate in front/side of the passer
      const nearnessScore = 1.6 - dist / (preferForward ? 36 : 20);
      const fwdBonus = preferForward ? (dx * attackSign) / 28 : 0;
      const coneBonus = Math.max(0, align) * 1.45;
      const score = coneBonus + nearnessScore + fwdBonus;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastNow) / 1000);
    this.lastNow = now;
    // Clamp simulation step <= 0.05s to prevent tunneling
    const dt = Math.min(rawDt, 0.05);

    if (this.shellState !== 'paused' && this.shellState !== 'halftime') {
      this.elapsed += dt;
      this.camTrauma = Math.max(0, this.camTrauma - dt * 1.8);

      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else if (this.phase === 'splash_juggle') {
        this.stepSplashJuggle(dt);
      } else if (this.phase === 'warmup') {
        this.stepWarmup(dt);
      } else if (this.phase === 'intro_ceremony') {
        this.stepIntroCeremony(dt);
      } else {
        this.stepMatch(dt);
      }

      this.syncBallVisuals(dt);
      this.updateRigs(dt);
      this.updateCamera(dt);
      this.stadium.update(dt, this.elapsed);

      if (this.shellState === 'playing') {
        this.hudAccum += dt;
        if (this.hudAccum >= 0.08) {
          this.hudAccum = 0;
          this.emitHud();
        }
        this.emitRadar();
        this.jumbotronAccum += dt;
        if (this.jumbotronAccum >= 1.0) {
          this.jumbotronAccum = 0;
          const clk = this.getDisplayClock();
          this.stadium.updateJumbotron(
            this.homeClub.shortName,
            this.awayClub.shortName,
            this.homeGoals,
            this.awayGoals,
            `${String(clk.minute).padStart(2, '0')}'`,
          );
        }
      }
    }

    this.stadium.render();

    if (this.stadium.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  /** Software-WebGL GPU-fence pacing so headless Chromium never starves the main thread */
  private afterDraw(cb: () => void): void {
    const gl = this.stadium.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private stepSplashJuggle(dt: number): void {
    const star = this.agents[9];
    star.x = 0;
    star.z = 0;
    star.yaw = 0.22 + Math.sin(this.elapsed * 0.4) * 0.14;
    star.state = 'juggle';
    star.stateTime += dt;

    // Parabolic ball bounce synchronized directly to alternating right/left foot taps
    const cycle = (this.elapsed * 4.4) % (Math.PI * 2);
    const isRightTurn = cycle < Math.PI;
    const localPhase = isRightTurn ? cycle : cycle - Math.PI;
    const arc = Math.sin(localPhase);
    const footSide = isRightTurn ? 0.14 : -0.14;
    this.ball.pos.x = damp(this.ball.pos.x, footSide, 14, dt);
    this.ball.pos.z = 0.56 + Math.sin(localPhase) * 0.08;
    this.ball.pos.y = 0.24 + Math.pow(Math.max(0, arc), 0.75) * 0.52;
    this.ball.omega.x = 5.5;
    this.ball.omega.y = 2.0;
    this.ball.omega.z = isRightTurn ? -3.0 : 3.0;
    this.stadium.setExcitement(0.32 + arc * 0.12);
  }

  private stepIntroCeremony(dt: number): void {
    this.introTimer += dt;
    this.refStateTime += dt;

    if (this.introTimer < 2.2) {
      // Stage 1: Referee walks in from midfield toward the center spot
      if (this.introStage !== 'ref_walk') {
        this.introStage = 'ref_walk';
        this.refState = 'jog';
        this.refStateTime = 0;
      }
      const p = clamp(this.introTimer / 2.2, 0, 1);
      this.refX = 0;
      this.refZ = -10.5 + p * 9.7;
      this.refYaw = 0; // facing +Z toward ball
      this.refSpeed = 3.2 * (1 - p * 0.45);
      this.ball.pos.x = 0;
      this.ball.pos.y = PITCH.BALL_RADIUS;
      this.ball.pos.z = 0;
    } else if (this.introTimer < 5.8) {
      // Stage 2: Referee crouches, scoops up the match ball, and holds it while Formations appear
      if (this.introStage !== 'ref_pickup') {
        this.introStage = 'ref_pickup';
        this.refState = 'ref_pickup';
        this.refStateTime = 0;
        this.refSpeed = 0;
      }
      this.refZ = -0.8;
      this.refYaw = Math.sin(this.introTimer * 0.9) * 0.3;
      const lift = clamp((this.refStateTime - 0.3) / 0.42, 0, 1);
      this.ball.pos.x = this.refX + Math.sin(this.refYaw) * 0.48;
      this.ball.pos.z = this.refZ + Math.cos(this.refYaw) * 0.48;
      this.ball.pos.y = PITCH.BALL_RADIUS + lift * 0.84;
    } else if (this.introTimer < 7.2) {
      // Stage 3: Referee bends down and sets ball onto center spot
      if (this.introStage !== 'ref_place') {
        this.introStage = 'ref_place';
        this.refState = 'ref_place';
        this.refStateTime = 0;
        this.refSpeed = 0;
      }
      const drop = clamp(this.refStateTime / 0.38, 0, 1);
      this.ball.pos.x = 0;
      this.ball.pos.z = 0;
      this.ball.pos.y = PITCH.BALL_RADIUS + (1 - drop) * 0.84;
    } else {
      this.introStage = 'none';
      this.statusBanner = 'SAQUE INICIAL';
      this.resetForKickoff('home');
      this.emitHud();
    }
  }

  private stepWarmup(dt: number): void {
    // Players gently jog & perform curling free-kick drills during the menu camera orbit
    for (const a of this.agents) {
      if (a.isGk) {
        a.x = a.side === 'home' ? -PITCH.HALF_L + 1.8 : PITCH.HALF_L - 1.8;
        a.z = Math.sin(this.elapsed * 1.4 + a.id) * 1.8;
        a.vx = 0;
        a.vz = Math.cos(this.elapsed * 1.4 + a.id) * 1.2;
        a.yaw = a.side === 'home' ? Math.PI / 2 : -Math.PI / 2;
        a.state = 'jockey';
      } else if (a.id === 9) {
        a.x = 24;
        a.z = 5;
        a.vx = 0;
        a.vz = 0;
        a.yaw = Math.atan2(PITCH.HALF_L - a.x, -a.z);
        a.stateTime += dt;
        if (a.state === 'kick' && a.stateTime > 0.45) a.state = 'idle';
      } else {
        const ang = this.elapsed * 0.45 + a.id * 1.3;
        const tx = a.homeAnchorX * 0.62 + Math.cos(ang) * 4.5;
        const tz = a.homeAnchorZ * 0.72 + Math.sin(ang) * 4.5;
        a.vx = (tx - a.x) * 1.4;
        a.vz = (tz - a.z) * 1.4;
        a.x += a.vx * dt;
        a.z += a.vz * dt;
        if (Math.hypot(a.vx, a.vz) > 0.1) a.yaw = Math.atan2(a.vx, a.vz);
        a.state = 'jog';
      }
      a.stateTime += dt;
    }

    this.warmupShotTimer -= dt;
    if (this.warmupShotTimer <= 0) {
      this.warmupShotTimer = 4.6;
      const kicker = this.agents[9];
      this.ball.pos.x = 25.4;
      this.ball.pos.y = PITCH.BALL_RADIUS;
      this.ball.pos.z = 4.5;
      const sideBias = Math.sin(this.elapsed) * 2.2;
      this.kickBall(kicker, 24.5, 5.4, (-4.5 + sideBias) * 0.9, 28, false);
    }

    stepBallPhysics(this.ball, dt, this.settings.moisture, _ballStepRes);
    this.stadium.homeNet.collideBall(this.ball.pos, this.ball.vel, PITCH.BALL_RADIUS);
    this.stadium.awayNet.collideBall(this.ball.pos, this.ball.vel, PITCH.BALL_RADIUS);
    this.stadium.setExcitement(0.28 + Math.sin(this.elapsed * 0.6) * 0.08);
  }

  private stepMatch(dt: number): void {
    this.ownerPickupLock = Math.max(0, this.ownerPickupLock - dt);

    if (this.chargeType !== 'none') {
      this.chargeTime = Math.min(1.0, this.chargeTime + dt);
      if (this.chargeTime >= 1.0) {
        this.executeUserKick(this.chargeType, 1.0);
        this.chargeType = 'none';
        this.chargeTime = 0;
      }
    }

    this.lastShotAge += dt;

    if (this.phase === 'corner_kick') {
      this.phaseTimer += dt;
      if (this.cornerTeamSide === 'home') {
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
          this.cornerAimNorm = clamp(this.cornerAimNorm - dt * 1.4, -1, 1);
        }
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
          this.cornerAimNorm = clamp(this.cornerAimNorm + dt * 1.4, -1, 1);
        }
      } else {
        this.cornerAiTimer -= dt;
        if (this.cornerAiTimer <= 0) {
          this.executeCornerKick('driven');
        }
      }
      if (this.cornerTaker) this.cornerTaker.stateTime += dt;
      this.refStateTime += dt;
      return;
    }

    if (this.phase === 'miss_reaction') {
      this.phaseTimer -= dt;
      if (this.missShooter) {
        this.missShooter.state = 'miss_reaction';
        this.missShooter.stateTime += dt;
      }
      this.refStateTime += dt;
      stepBallPhysics(this.ball, dt, this.settings.moisture, _ballStepRes);
      if (this.phaseTimer <= 0) {
        this.startGoalKick(this.missGoalSide);
      }
      return;
    }

    if (this.phase === 'kickoff') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'live';
        this.statusBanner = null;
        if (this.kickoffSide === 'away') {
          this.kickBall(this.agents[11 + 9], -11, 0.2, 3.5, 0, true);
        }
      }
      return;
    }

    if (this.phase === 'goal_celebration') {
      this.phaseTimer -= dt;
      stepBallPhysics(this.ball, dt, this.settings.moisture, _ballStepRes);
      this.stadium.homeNet.collideBall(this.ball.pos, this.ball.vel, PITCH.BALL_RADIUS);
      this.stadium.awayNet.collideBall(this.ball.pos, this.ball.vel, PITCH.BALL_RADIUS);
      for (const a of this.agents) {
        a.stateTime += dt;
        if (this.goalBanner && a.side === this.goalBanner.side && !a.isGk) {
          if (a === this.scorerAgent) {
            a.state = this.activeCelebAnim;
            a.vx *= 0.8;
            a.vz *= 0.8;
            // Face the orbiting celebration camera proudly
            const camYaw = Math.atan2(this.stadium.camera.position.x - a.x, this.stadium.camera.position.z - a.z);
            a.yaw += wrapAngle(camYaw - a.yaw) * Math.min(1, dt * 6);
          } else if (this.scorerAgent) {
            const d = Math.hypot(this.scorerAgent.x - a.x, this.scorerAgent.z - a.z);
            if (d > 2.8) {
              this.steerAgentTo(a, this.scorerAgent.x + (a.slotIndex - 5) * 0.4, this.scorerAgent.z + 1.5, 6.0, false, dt);
            } else {
              a.state = 'celebrate';
              a.vx *= 0.85;
              a.vz *= 0.85;
            }
          } else {
            a.state = 'celebrate';
            a.vx *= 0.9;
            a.vz *= 0.9;
          }
        } else {
          a.state = 'idle';
          a.vx *= 0.85;
          a.vz *= 0.85;
        }
      }
      if (this.phaseTimer <= 0) {
        this.goalBanner = null;
        this.scorerAgent = null;
        const conceded: TeamSide = this.kickoffSide;
        this.resetForKickoff(conceded);
      }
      return;
    }

    if (this.phase === 'halftime') {
      return;
    }

    if (this.phase === 'fulltime') return;

    if (this.passTimer > 0) {
      this.passTimer -= dt;
      if (this.passTimer <= 0) this.passReceiver = null;
    }

    // Advance match clock
    this.halfElapsedReal += dt;
    const halfDur = this.settings.halfMinutesReal * 60;
    if (this.halfElapsedReal >= halfDur) {
      if (this.half === 1) {
        this.phase = 'halftime';
        this.shellState = 'halftime';
        this.statusBanner = 'MEDIO TIEMPO';
        this.keys.clear();
        this.chargeType = 'none';
        this.chargeTime = 0;
        this.bus.emit('whistle', { kind: 'halftime' });
        this.bus.emit('halftime', undefined);
        this.emitHud();
        return;
      } else {
        this.finishMatch();
        return;
      }
    }

    // Track possession
    if (this.ballOwner) {
      if (this.ballOwner.side === 'home') this.homePossTime += dt;
      else this.awayPossTime += dt;
    }

    // Update all 22 players
    for (const a of this.agents) {
      a.kickCooldown = Math.max(0, a.kickCooldown - dt);
      a.impactGrimace = Math.max(0, a.impactGrimace - dt * 2.2);
      a.stateTime += dt;
      a.pointingForPass = false;

      if (a.tackleTimer > 0) {
        a.tackleTimer -= dt;
        const slideSpeed = 9.5 * (a.tackleTimer / 0.52);
        a.vx = a.tackleDirX * slideSpeed;
        a.vz = a.tackleDirZ * slideSpeed;
        a.x += a.vx * dt;
        a.z += a.vz * dt;
        // Check clean tackle ball steal
        if (Math.hypot(this.ball.pos.x - a.x, this.ball.pos.z - a.z) < 1.35 && this.ball.pos.y < 0.7) {
          if (this.ballOwner && this.ballOwner.side !== a.side) {
            this.ballOwner.impactGrimace = 1;
            this.ballOwner = null;
          }
          this.ball.vel.x = a.tackleDirX * 14;
          this.ball.vel.z = a.tackleDirZ * 14;
          this.ball.vel.y = 1.2;
          this.ownerPickupLock = 0.25;
          this.lastTouchSide = a.side;
          this.bus.emit('tackle', { hit: true });
        }
        continue;
      }

      if (a.isGk) {
        this.updateGoalkeeperAI(a, dt);
      } else if (a === this.activeAgent) {
        this.updateUserPlayer(a, dt);
      } else {
        this.updateOutfieldAI(a, dt);
      }

      // Clamp player within pitch + small apron
      a.x = clamp(a.x, -PITCH.HALF_L - 1.5, PITCH.HALF_L + 1.5);
      a.z = clamp(a.z, -PITCH.HALF_W - 1.5, PITCH.HALF_W + 1.5);
    }

    // Soft pairwise separation so players never clip into each other
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      for (let j = i + 1; j < this.agents.length; j++) {
        const b = this.agents[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.88) {
          const push = (0.88 - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
        }
      }
    }

    // Ball possession & physics
    if (this.ballOwner) {
      const o = this.ballOwner;
      const fwdX = Math.sin(o.yaw);
      const fwdZ = Math.cos(o.yaw);
      const dribbleDist = 0.62 + Math.sin(this.elapsed * 14) * 0.08 * clamp(Math.hypot(o.vx, o.vz) / 8, 0, 1);
      this.ball.pos.x = damp(this.ball.pos.x, o.x + fwdX * dribbleDist, 22, dt);
      this.ball.pos.z = damp(this.ball.pos.z, o.z + fwdZ * dribbleDist, 22, dt);
      this.ball.pos.y = PITCH.BALL_RADIUS;
      this.ball.vel.x = o.vx;
      this.ball.vel.z = o.vz;
      this.ball.vel.y = 0;
      this.ball.omega.z = -o.vx / PITCH.BALL_RADIUS;
      this.ball.omega.x = o.vz / PITCH.BALL_RADIUS;
    } else {
      stepBallPhysics(this.ball, dt, this.settings.moisture, _ballStepRes);
      if (_ballStepRes.hitPost) {
        this.camTrauma = Math.min(1, this.camTrauma + 0.45);
        this.bus.emit('post_hit', { speed: _ballStepRes.postSpeed });
      }
      const netHome = this.stadium.homeNet.collideBall(this.ball.pos, this.ball.vel, PITCH.BALL_RADIUS);
      const netAway = this.stadium.awayNet.collideBall(this.ball.pos, this.ball.vel, PITCH.BALL_RADIUS);
      if (netHome > 1.5) this.bus.emit('net_hit', { speed: netHome, side: 'home' });
      if (netAway > 1.5) this.bus.emit('net_hit', { speed: netAway, side: 'away' });

      if (_ballStepRes.scoredSide) {
        this.handleGoal(_ballStepRes.scoredSide);
        return;
      }

      if (_ballStepRes.outOfBounds) {
        this.handleOutOfBounds(_ballStepRes.outOfBounds);
      }
    }

    // Attempt ball pickup / standing interception
    if (this.ownerPickupLock <= 0 && this.ball.pos.y < 1.15) {
      let best: PlayerAgent | null = null;
      let bestD = 1.02;
      for (const a of this.agents) {
        if (a === this.ballOwner || a.kickCooldown > 0 || a.tackleTimer > 0) continue;
        // Goalkeepers only claim balls inside their own penalty box
        if (a.isGk) {
          const inOwnBox =
            a.side === 'home'
              ? this.ball.pos.x <= -PITCH.HALF_L + 16.5 && Math.abs(this.ball.pos.z) <= 18
              : this.ball.pos.x >= PITCH.HALF_L - 16.5 && Math.abs(this.ball.pos.z) <= 18;
          if (!inOwnBox) continue;
        }
        const d = Math.hypot(a.x - this.ball.pos.x, a.z - this.ball.pos.z);
        const reach = a.isGk ? 1.55 : a.diveTimer > 0 ? 1.7 : 0.96;
        if (d < reach && d < bestD + (a.isGk ? 0.55 : 0)) {
          if (this.ballOwner && this.ballOwner.side === a.side) continue;
          // Standing tackle steal check
          if (this.ballOwner && Math.random() > (a.profile.stats.def / 100) * 0.28) continue;
          bestD = d;
          best = a;
        }
      }
      if (best) {
        if (this.ballOwner) {
          this.ballOwner.impactGrimace = 0.85;
          this.ownerPickupLock = 0.22;
        }
        this.ballOwner = best;
        this.lastTouchSide = best.side;
        this.lastTouchAgent = best;
        if (best.side === 'home' && !best.isGk) {
          this.setActiveAgent(best);
        }
      }
    }

    // Auto-switch to nearest home defender if user player is far behind the ball
    if ((!this.ballOwner || this.ballOwner.side === 'away') && !this.activeAgent.isGk) {
      const curD = Math.hypot(this.activeAgent.x - this.ball.pos.x, this.activeAgent.z - this.ball.pos.z);
      if (curD > 16) {
        let closest: PlayerAgent | null = null;
        let minD = curD - 6;
        for (let i = 1; i < 11; i++) {
          const d = Math.hypot(this.agents[i].x - this.ball.pos.x, this.agents[i].z - this.ball.pos.z);
          if (d < minD) {
            minD = d;
            closest = this.agents[i];
          }
        }
        if (closest) this.setActiveAgent(closest);
      }
    }

    // Dynamic crowd excitement scales when ball enters either penalty area
    const danger = clamp((Math.abs(this.ball.pos.x) - 24) / 28, 0, 1);
    const targetExc = 0.2 + danger * 0.65;
    this.excitement = damp(this.excitement, targetExc, 2.0, dt);
    this.stadium.setExcitement(this.excitement);
    this.bus.emit('crowd_excitement', { level: this.excitement });
  }

  private updateUserPlayer(a: PlayerAgent, dt: number): void {
    const { ix, iz } = this.getMoveInput();
    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && a.stamina > 0.08;
    const jockeying = this.keys.has('KeyC');
    const pac = 0.84 + (a.profile.stats.pac / 100) * 0.24;
    const fatigueScale = 0.78 + a.stamina * 0.22;
    const maxSpeed = (sprinting ? 8.6 : jockeying ? 4.8 : 6.4) * pac * fatigueScale * (this.ballOwner === a ? 0.93 : 1);

    const hasInput = Math.hypot(ix, iz) > 0.05;
    const tvx = hasInput ? ix * maxSpeed : 0;
    const tvz = hasInput ? iz * maxSpeed : 0;
    const accel = hasInput ? 11 : 10;
    a.vx = damp(a.vx, tvx, accel, dt);
    a.vz = damp(a.vz, tvz, accel, dt);
    a.x += a.vx * dt;
    a.z += a.vz * dt;

    const spd = Math.hypot(a.vx, a.vz);
    if (jockeying) {
      const targetYaw = Math.atan2(this.ball.pos.x - a.x, this.ball.pos.z - a.z);
      const diff = wrapAngle(targetYaw - a.yaw);
      a.turnRate = diff * 10;
      a.yaw += diff * Math.min(1, dt * 10);
    } else if (spd > 0.25) {
      const targetYaw = Math.atan2(a.vx, a.vz);
      const diff = wrapAngle(targetYaw - a.yaw);
      a.turnRate = diff * 11;
      a.yaw += diff * Math.min(1, dt * 11);
    } else {
      a.turnRate = damp(a.turnRate, 0, 8, dt);
    }

    if (sprinting && spd > 4.5) {
      a.stamina = Math.max(0.05, a.stamina - dt * 0.055);
    } else {
      a.stamina = Math.min(1, a.stamina + dt * (spd < 1 ? 0.05 : 0.018));
    }

    if (a.state === 'kick' && a.stateTime < 0.34) return;
    a.state = jockeying ? 'jockey' : spd < 0.35 ? 'idle' : sprinting && spd > 5.8 ? 'sprint' : 'jog';
  }

  private updateOutfieldAI(a: PlayerAgent, dt: number): void {
    const isAttacking = this.ballOwner
      ? this.ballOwner.side === a.side
      : this.lastTouchSide === a.side;
    const attackSign = a.side === 'home' ? 1 : -1;

    // Ball-carrier AI decision tree (away team, or brief moment on home AI)
    if (this.ballOwner === a) {
      a.aiThinkTimer -= dt;
      const goalX = attackSign * PITCH.HALF_L;
      const distGoal = Math.hypot(goalX - a.x, -a.z);

      if (a.aiThinkTimer <= 0) {
        a.aiThinkTimer = 0.45 + Math.random() * 0.45;
        // Shoot when inside striking range
        if (distGoal < 24 && Math.abs(a.z) < 16) {
          const gz = (Math.random() - 0.5) * 5.6;
          const dx = goalX - a.x;
          const dz = gz - a.z;
          const d = Math.hypot(dx, dz) || 1;
          const sp = 24 + Math.random() * 7;
          this.kickBall(a, (dx / d) * sp, 3.0 + Math.random() * 3.0, (dz / d) * sp, (Math.random() - 0.5) * 26, false);
          return;
        }
        // Check nearest opponent pressure -> pass
        const oppDist = this.nearestOpponentDist(a);
        if (oppDist < 4.5 || Math.random() < 0.32) {
          const mate = this.findBestPassTarget(a, attackSign, (Math.random() - 0.5) * 0.7, true);
          if (mate) {
            const dx = mate.x - a.x;
            const dz = mate.z - a.z;
            const d = Math.hypot(dx, dz) || 1;
            const sp = clamp(12 + d * 0.48, 13, 25);
            this.kickBall(a, (dx / d) * sp, 0.5, (dz / d) * sp, 0, true, mate);
            return;
          }
        }
      }

      // Dribble toward opponent goal with slight weave away from nearest defender
      this.steerAgentTo(a, goalX - attackSign * 6, clamp(a.z * 0.75, -14, 14), 6.2, false, dt);
      return;
    }

    // Off-ball tactical positioning using block shifting + open-space potential field
    const ballShiftX = this.ball.pos.x * 0.38;
    const ballShiftZ = this.ball.pos.z * 0.34;
    const phasePush = isAttacking ? attackSign * 11 : -attackSign * 8;
    const buildupBias =
      a.side === 'home'
        ? this.tactics.buildup === 'contraataque'
          ? 7
          : this.tactics.buildup === 'posesion'
            ? -3
            : 2
        : 0;

    let tx = a.homeAnchorX + ballShiftX + phasePush + (isAttacking ? attackSign * buildupBias : 0);
    let tz = a.homeAnchorZ + ballShiftZ;

    if (isAttacking && a.slotIndex >= 7) {
      // Offensive runs into open space (Voronoi-style sample away from closest defender)
      a.aiThinkTimer -= dt;
      if (a.aiThinkTimer <= 0) {
        a.aiThinkTimer = 1.1 + Math.random() * 0.8;
        let bestOx = 0;
        let bestOz = 0;
        let bestSpace = -1;
        for (let k = 0; k < 5; k++) {
          const ox = attackSign * (3 + k * 2.5);
          const oz = (k - 2) * 4.5;
          const sx = clamp(tx + ox, -PITCH.HALF_L + 6, PITCH.HALF_L - 6);
          const sz = clamp(tz + oz, -PITCH.HALF_W + 4, PITCH.HALF_W - 4);
          const space = this.nearestOpponentDistAt(a.side, sx, sz);
          if (space > bestSpace) {
            bestSpace = space;
            bestOx = ox;
            bestOz = oz;
          }
        }
        a.aiRunOffsetX = bestOx;
        a.aiRunOffsetZ = bestOz;
      }
      tx += a.aiRunOffsetX;
      tz += a.aiRunOffsetZ;
      a.pointingForPass = this.nearestOpponentDist(a) > 6.5 && (a.x - this.ball.pos.x) * attackSign > 6;
    }

    // Natural pass receiving & loose-ball intercept chasing for BOTH teams
    const ballMoving = !this.ballOwner && Math.hypot(this.ball.vel.x, this.ball.vel.z) > 1.0;
    const isPassTarget = this.passTimer > 0 && a === this.passReceiver;
    const isPresser =
      (!this.ballOwner && this.isClosestOutfieldToBall(a)) ||
      (!isAttacking && this.isClosestOutfieldToBall(a));

    if (isPassTarget || (ballMoving && isPresser)) {
      computeInterceptPoint(
        a.x,
        a.z,
        7.8,
        this.ball.pos.x,
        this.ball.pos.z,
        this.ball.vel.x,
        this.ball.vel.z,
        _interceptOut,
      );
      tx = _interceptOut.x;
      tz = _interceptOut.z;
    } else if (isPresser) {
      tx = this.ball.pos.x - attackSign * 0.6;
      tz = this.ball.pos.z;
    }

    tx = clamp(tx, -PITCH.HALF_L + 3, PITCH.HALF_L - 3);
    tz = clamp(tz, -PITCH.HALF_W + 2.5, PITCH.HALF_W - 2.5);

    const dist = Math.hypot(tx - a.x, tz - a.z);
    const shouldSprint =
      isPassTarget || (isPresser && dist > 2.5) || (dist > 14 && a.stamina > 0.25);
    const maxSp = shouldSprint ? 7.9 : dist > 4 ? 5.8 : 3.4;
    this.steerAgentTo(a, tx, tz, maxSp, shouldSprint, dt);

    if (a.state !== 'kick' && dist < 1.2) {
      const lookYaw = Math.atan2(this.ball.pos.x - a.x, this.ball.pos.z - a.z);
      a.yaw += wrapAngle(lookYaw - a.yaw) * Math.min(1, dt * 6);
    }
  }

  private updateGoalkeeperAI(a: PlayerAgent, dt: number): void {
    // If goalkeeper caught the ball, quickly distribute forward to a teammate
    if (this.ballOwner === a) {
      a.aiThinkTimer -= dt;
      a.vx = 0;
      a.vz = 0;
      a.state = 'idle';
      if (a.aiThinkTimer <= 0) {
        a.aiThinkTimer = 0.75;
        const dir = a.side === 'home' ? 1 : -1;
        this.kickBall(a, dir * 24, 6.2, (Math.random() - 0.5) * 14, 0, true);
      }
      return;
    }

    if (a.diveTimer > 0) {
      a.diveTimer -= dt;
      a.vz = a.diveDir * 6.8 * (a.diveTimer / 0.72);
      a.z = clamp(a.z + a.vz * dt, -PITCH.GOAL_HALF_W - 0.8, PITCH.GOAL_HALF_W + 0.8);
      a.state = 'gk_dive';

      // Real glove parry/deflection collision during dive!
      const ballDist = Math.hypot(this.ball.pos.x - a.x, this.ball.pos.z - a.z);
      if (ballDist < 1.85 && this.ball.pos.y < 2.65 && this.ownerPickupLock <= 0) {
        const pushX = a.side === 'home' ? 1 : -1;
        const speed = Math.hypot(this.ball.vel.x, this.ball.vel.y, this.ball.vel.z);
        this.ball.vel.x = pushX * (8 + Math.random() * 6);
        this.ball.vel.y = 2.8 + Math.random() * 2.5;
        this.ball.vel.z = a.diveDir * (12 + Math.random() * 6);
        this.lastTouchSide = a.side;
        this.lastTouchAgent = a;
        this.ownerPickupLock = 0.35;
        this.camTrauma = Math.min(1, this.camTrauma + 0.38);
        this.stadium.particles.burst(this.ball.pos.x, this.ball.pos.y, this.ball.pos.z, 12, 4.8, 0xf8fafc, 0.9, 0.9);
        this.bus.emit('gk_save', { speed: Math.max(12, speed) });
      }
      return;
    }

    const goalX = a.side === 'home' ? -PITCH.HALF_L : PITCH.HALF_L;
    // Responsive predictive shot crossing detection -> dramatic flying dive!
    const pred = predictBallCrossingX(this.ball.pos, this.ball.vel, goalX + (a.side === 'home' ? 1.2 : -1.2), 1.15);
    const ballSpeed = Math.hypot(this.ball.vel.x, this.ball.vel.z);
    if (pred.willCross && ballSpeed > 8.5 && Math.abs(pred.z) < PITCH.GOAL_HALF_W + 1.4 && pred.y < PITCH.GOAL_HEIGHT + 1.1) {
      const dz = pred.z - a.z;
      if (Math.abs(dz) > 0.45 && pred.time < 0.85) {
        a.diveTimer = 0.72;
        a.diveDir = dz >= 0 ? 1 : -1;
        a.diveHeight = clamp((pred.y - 0.35) / 1.85, 0, 1);
        a.state = 'gk_dive';
        a.stateTime = 0;
        return;
      }
      this.steerAgentTo(a, a.x, clamp(pred.z, -PITCH.GOAL_HALF_W + 0.4, PITCH.GOAL_HALF_W - 0.4), 7.6, true, dt);
      return;
    }

    // Standard angle-bisector positioning strictly clamped inside own penalty box
    computeGoalkeeperBisector(a.side, this.ball.pos.x, this.ball.pos.z, _gkTarget);
    const clampedX =
      a.side === 'home'
        ? clamp(_gkTarget.x, -PITCH.HALF_L + 0.6, -PITCH.HALF_L + 15.2)
        : clamp(_gkTarget.x, PITCH.HALF_L - 15.2, PITCH.HALF_L - 0.6);
    const clampedZ = clamp(_gkTarget.z, -12.5, 12.5);
    this.steerAgentTo(a, clampedX, clampedZ, 5.8, false, dt);
    const faceBall = Math.atan2(this.ball.pos.x - a.x, this.ball.pos.z - a.z);
    a.yaw += wrapAngle(faceBall - a.yaw) * Math.min(1, dt * 8);
    if (Math.hypot(a.vx, a.vz) > 0.25) a.state = 'jockey';
  }

  private steerAgentTo(a: PlayerAgent, tx: number, tz: number, speed: number, sprint: boolean, dt: number): void {
    const dx = tx - a.x;
    const dz = tz - a.z;
    const d = Math.hypot(dx, dz);
    const pac = 0.85 + (a.profile.stats.pac / 100) * 0.22;
    const desired = d < 0.35 ? 0 : Math.min(speed * pac, d * 4.5);
    const tvx = d > 0.01 ? (dx / d) * desired : 0;
    const tvz = d > 0.01 ? (dz / d) * desired : 0;
    a.vx = damp(a.vx, tvx, 8.5, dt);
    a.vz = damp(a.vz, tvz, 8.5, dt);
    a.x += a.vx * dt;
    a.z += a.vz * dt;

    const spd = Math.hypot(a.vx, a.vz);
    if (spd > 0.3) {
      const targetYaw = Math.atan2(a.vx, a.vz);
      const diff = wrapAngle(targetYaw - a.yaw);
      a.turnRate = diff * 9;
      a.yaw += diff * Math.min(1, dt * 9);
    } else {
      a.turnRate = damp(a.turnRate, 0, 8, dt);
    }

    if (sprint && spd > 4.5) a.stamina = Math.max(0.1, a.stamina - dt * 0.032);
    else a.stamina = Math.min(1, a.stamina + dt * 0.025);

    if (a.state === 'kick' && a.stateTime < 0.34) return;
    a.state = spd < 0.35 ? 'idle' : sprint && spd > 5.8 ? 'sprint' : 'jog';
  }

  private nearestOpponentDist(a: PlayerAgent): number {
    return this.nearestOpponentDistAt(a.side, a.x, a.z);
  }

  private nearestOpponentDistAt(side: TeamSide, x: number, z: number): number {
    const start = side === 'home' ? 11 : 0;
    let best = Infinity;
    for (let i = start; i < start + 11; i++) {
      const d = Math.hypot(this.agents[i].x - x, this.agents[i].z - z);
      if (d < best) best = d;
    }
    return best;
  }

  private isClosestOutfieldToBall(a: PlayerAgent): boolean {
    const start = a.side === 'home' ? 1 : 12;
    const end = a.side === 'home' ? 11 : 22;
    const myD = Math.hypot(a.x - this.ball.pos.x, a.z - this.ball.pos.z);
    for (let i = start; i < end; i++) {
      const o = this.agents[i];
      if (o === a) continue;
      if (Math.hypot(o.x - this.ball.pos.x, o.z - this.ball.pos.z) < myD) return false;
    }
    return true;
  }

  private handleGoal(scoringSide: TeamSide): void {
    if (scoringSide === 'home') this.homeGoals++;
    else this.awayGoals++;

    const scorerAgent =
      this.lastTouchAgent && this.lastTouchAgent.side === scoringSide
        ? this.lastTouchAgent
        : scoringSide === 'home'
          ? this.agents[9]
          : this.agents[11 + 9];
    this.scorerAgent = scorerAgent;
    const scorer = scorerAgent.profile.shortName;
    const teamName = scoringSide === 'home' ? this.homeClub.name : this.awayClub.name;
    const minute = this.getDisplayClock().minute;

    // Pick PS5 iconic celebration style from user setting (or cycle on 'auto')
    if (this.settings.celebrationStyle === 'arms_crossed') {
      this.activeCelebAnim = 'celebrate_arms';
    } else if (this.settings.celebrationStyle === 'binoculars') {
      this.activeCelebAnim = 'celebrate_binoculars';
    } else if (this.settings.celebrationStyle === 'mask') {
      this.activeCelebAnim = 'celebrate_mask';
    } else {
      this.activeCelebAnim = CELEBRATION_CYCLE[this.autoCelebIndex % CELEBRATION_CYCLE.length];
      this.autoCelebIndex++;
    }

    this.goalBanner = {
      scorer,
      teamName,
      side: scoringSide,
      minute,
      celebrationName: CELEBRATION_LABELS[this.activeCelebAnim],
    };
    this.kickoffSide = scoringSide === 'home' ? 'away' : 'home';
    this.phase = 'goal_celebration';
    this.phaseTimer = 4.2;
    this.ballOwner = null;
    this.passReceiver = null;
    this.passTimer = 0;
    this.camTrauma = 0.72;
    this.excitement = 1.0;
    this.stadium.setExcitement(1.0);
    this.stadium.triggerGoalCelebration(scoringSide);
    this.stadium.updateJumbotron(
      this.homeClub.shortName,
      this.awayClub.shortName,
      this.homeGoals,
      this.awayGoals,
      `${String(minute).padStart(2, '0')}'`,
    );
    this.bus.emit('goal', { side: scoringSide, scorer, teamName, minute });
    this.emitHud();
  }

  private handleOutOfBounds(kind: 'touchline' | 'goalline'): void {
    if (kind === 'goalline') {
      const endSide: TeamSide = this.ball.pos.x >= 0 ? 'away' : 'home'; // defending team of that goal
      const attackingSide: TeamSide = endSide === 'home' ? 'away' : 'home';
      const zSign: -1 | 1 = this.ball.pos.z >= 0 ? 1 : -1;

      if (this.lastTouchSide === endSide) {
        // Defender or GK touched it last behind their own goal line -> REAL CORNER KICK!
        this.triggerCornerKick(attackingSide, zSign);
        return;
      }

      // Attacker missed wide/over the goal -> Realistic Miss Reaction gesture -> Goal Kick!
      const shooter =
        this.lastTouchAgent && this.lastTouchAgent.side === attackingSide
          ? this.lastTouchAgent
          : attackingSide === 'home'
            ? this.agents[9]
            : this.agents[11 + 9];
      if (this.lastShotAge < 4.5 || Math.abs(this.ball.pos.z) < 16) {
        this.triggerMissReaction(shooter, endSide);
      } else {
        this.startGoalKick(endSide);
      }
      return;
    }

    // Fast fluid throw-in restart for touchline
    const awardSide: TeamSide = this.lastTouchSide === 'home' ? 'away' : 'home';
    this.ball.pos.x = clamp(this.ball.pos.x, -PITCH.HALF_L + 3.5, PITCH.HALF_L - 3.5);
    this.ball.pos.z = clamp(this.ball.pos.z, -PITCH.HALF_W + 2.5, PITCH.HALF_W - 2.5);
    this.ball.pos.y = PITCH.BALL_RADIUS;
    this.ball.vel.x = 0;
    this.ball.vel.y = 0;
    this.ball.vel.z = 0;
    this.ball.omega.y = 0;

    const start = awardSide === 'home' ? 1 : 12;
    let taker = this.agents[start];
    let bestD = Infinity;
    for (let i = start; i < start + 10; i++) {
      const d = Math.hypot(this.agents[i].x - this.ball.pos.x, this.agents[i].z - this.ball.pos.z);
      if (d < bestD) {
        bestD = d;
        taker = this.agents[i];
      }
    }
    taker.x = this.ball.pos.x + (awardSide === 'home' ? -0.6 : 0.6);
    taker.z = this.ball.pos.z;
    taker.vx = 0;
    taker.vz = 0;
    this.ballOwner = taker;
    this.ownerPickupLock = 0.35;
    if (awardSide === 'home') this.setActiveAgent(taker);
    this.bus.emit('whistle', { kind: 'foul' });
  }

  private finishMatch(): void {
    this.phase = 'fulltime';
    this.shellState = 'gameover';
    this.bus.emit('whistle', { kind: 'fulltime' });
    const totalPoss = Math.max(0.1, this.homePossTime + this.awayPossTime);
    const homePossession = Math.round((this.homePossTime / totalPoss) * 100);
    const won = this.homeGoals > this.awayGoals;
    const drew = this.homeGoals === this.awayGoals;
    const summary: MatchSummary = {
      homeClub: this.homeClub,
      awayClub: this.awayClub,
      homeGoals: this.homeGoals,
      awayGoals: this.awayGoals,
      homeShots: this.homeShots,
      awayShots: this.awayShots,
      homePossession,
      awayPossession: 100 - homePossession,
      coinsEarned: won ? 1200 : drew ? 600 : 300,
      xpEarned: won ? 450 : drew ? 240 : 120,
      context: this.matchContext,
      contextFixtureId: this.contextFixtureId,
      contextCupMatchId: this.contextCupMatchId,
    };
    this.bus.emit('match_end', summary);
  }

  private syncBallVisuals(dt: number): void {
    this.ballMesh.position.set(this.ball.pos.x, this.ball.pos.y, this.ball.pos.z);
    const wMag = Math.hypot(this.ball.omega.x, this.ball.omega.y, this.ball.omega.z);
    if (wMag > 0.01) {
      _spinAxis.set(this.ball.omega.x / wMag, this.ball.omega.y / wMag, this.ball.omega.z / wMag);
      _spinQuat.setFromAxisAngle(_spinAxis, wMag * dt);
      this.ballMesh.quaternion.premultiply(_spinQuat);
    }
    this.ballShadow.position.set(this.ball.pos.x, 0.018, this.ball.pos.z);
    const s = clamp(1 - (this.ball.pos.y - PITCH.BALL_RADIUS) * 0.06, 0.45, 1.0);
    this.ballShadow.scale.setScalar(s);
  }

  private updateRigs(dt: number): void {
    const inp = this.rigInput;
    inp.dt = dt;
    inp.elapsed = this.elapsed;
    inp.lookTarget.x = this.ball.pos.x;
    inp.lookTarget.y = this.ball.pos.y;
    inp.lookTarget.z = this.ball.pos.z;

    for (const a of this.agents) {
      a.rig.root.position.set(a.x, 0, a.z);
      a.rig.root.rotation.y = a.yaw;
      const spd = Math.hypot(a.vx, a.vz);
      inp.speed = spd;
      inp.maxSpeed = 8.4;
      inp.turnRate = a.turnRate;
      inp.decelerating = a.lastSpeed - spd > 4.5 * dt;
      a.lastSpeed = spd;
      inp.stamina = a.stamina;
      inp.state = a.state;
      inp.stateTime = a.stateTime;
      inp.pointingForPass = a.pointingForPass;
      inp.impactGrimace = a.impactGrimace;
      inp.diveDir = a.diveDir;
      inp.diveHeight = a.diveHeight;
      inp.kickLeg = a.kickLeg;
      a.rig.update(inp);
    }

    // Update Referee 3D rig (visible during intro ceremony and gently tracking play in live match)
    if (this.refereeRig.root.visible) {
      if (this.phase === 'live') {
        const tx = clamp(this.ball.pos.x - 9, -38, 38);
        const tz = clamp(this.ball.pos.z - 12, -26, 26);
        const dx = tx - this.refX;
        const dz = tz - this.refZ;
        const d = Math.hypot(dx, dz);
        this.refSpeed = d > 1.5 ? Math.min(4.8, d * 1.4) : 0;
        if (d > 1.5) {
          this.refX += (dx / d) * this.refSpeed * dt;
          this.refZ += (dz / d) * this.refSpeed * dt;
          this.refYaw = Math.atan2(dx, dz);
          this.refState = 'jog';
        } else {
          this.refYaw = Math.atan2(this.ball.pos.x - this.refX, this.ball.pos.z - this.refZ);
          this.refState = 'idle';
        }
        this.refStateTime += dt;
      }
      this.refereeRig.root.position.set(this.refX, 0, this.refZ);
      this.refereeRig.root.rotation.y = this.refYaw;
      inp.speed = this.refSpeed;
      inp.maxSpeed = 6.5;
      inp.turnRate = 0;
      inp.decelerating = false;
      inp.stamina = 0.95;
      inp.state = this.refState;
      inp.stateTime = this.refStateTime;
      inp.pointingForPass = false;
      inp.impactGrimace = 0;
      inp.diveDir = 0;
      this.refereeRig.update(inp);
    }
  }

  private updateCamera(dt: number): void {
    const cam = this.stadium.camera;
    if (this.phase === 'splash_juggle') {
      // Dramatic low PS5 hero portrait orbiting the star juggling "cascaritas"
      const ang = this.elapsed * 0.22 + 0.14;
      _camGoalPos.set(Math.sin(ang) * 3.85, 1.48 + Math.sin(this.elapsed * 0.5) * 0.06, Math.cos(ang) * 3.85);
      _camGoalLook.set(0, 1.06, 0.08);
      cam.position.x = damp(cam.position.x, _camGoalPos.x, 3.2, dt);
      cam.position.y = damp(cam.position.y, _camGoalPos.y, 3.2, dt);
      cam.position.z = damp(cam.position.z, _camGoalPos.z, 3.2, dt);
      _camLookCur.x = damp(_camLookCur.x, _camGoalLook.x, 4.0, dt);
      _camLookCur.y = damp(_camLookCur.y, _camGoalLook.y, 4.0, dt);
      _camLookCur.z = damp(_camLookCur.z, _camGoalLook.z, 4.0, dt);
      if (Math.abs(cam.fov - 40) > 0.1) {
        cam.fov = damp(cam.fov, 40, 4, dt);
        cam.updateProjectionMatrix();
      }
      cam.lookAt(_camLookCur);
      return;
    }

    if (this.phase === 'intro_ceremony') {
      const ang = 0.45 + this.introTimer * 0.14;
      const dist = this.introStage === 'ref_pickup' ? 6.8 : 11.5;
      _camGoalPos.set(Math.sin(ang) * dist, this.introStage === 'ref_pickup' ? 2.4 : 4.8, Math.cos(ang) * dist);
      _camGoalLook.set(0, 1.05, this.refZ * 0.4);
      cam.position.x = damp(cam.position.x, _camGoalPos.x, 3.2, dt);
      cam.position.y = damp(cam.position.y, _camGoalPos.y, 3.2, dt);
      cam.position.z = damp(cam.position.z, _camGoalPos.z, 3.2, dt);
      _camLookCur.x = damp(_camLookCur.x, _camGoalLook.x, 3.8, dt);
      _camLookCur.y = damp(_camLookCur.y, _camGoalLook.y, 3.8, dt);
      _camLookCur.z = damp(_camLookCur.z, _camGoalLook.z, 3.8, dt);
      cam.lookAt(_camLookCur);
      return;
    }

    if (this.phase === 'corner_kick') {
      // Dramatic low corner-arc broadcast angle matching Reference Image 1!
      const endX = this.cornerEndSign * PITCH.HALF_L;
      const bx = this.ball.pos.x;
      const bz = this.ball.pos.z;
      const camX = bx + this.cornerEndSign * 0.92;
      const camZ = bz + this.cornerZSign * 3.15;
      _camGoalPos.set(camX, 1.05, camZ);
      _camGoalLook.set(
        endX - this.cornerEndSign * (8.5 + this.cornerAimNorm * 4.5),
        1.15,
        this.cornerZSign * (6.0 - this.cornerAimNorm * 8.0),
      );
      cam.position.x = damp(cam.position.x, _camGoalPos.x, 4.0, dt);
      cam.position.y = damp(cam.position.y, _camGoalPos.y, 4.0, dt);
      cam.position.z = damp(cam.position.z, _camGoalPos.z, 4.0, dt);
      _camLookCur.x = damp(_camLookCur.x, _camGoalLook.x, 5.0, dt);
      _camLookCur.y = damp(_camLookCur.y, _camGoalLook.y, 5.0, dt);
      _camLookCur.z = damp(_camLookCur.z, _camGoalLook.z, 5.0, dt);
      if (Math.abs(cam.fov - 52) > 0.1) {
        cam.fov = damp(cam.fov, 52, 4.5, dt);
        cam.updateProjectionMatrix();
      }
      cam.lookAt(_camLookCur);
      return;
    }

    if (this.phase === 'miss_reaction' && this.missShooter) {
      // Expressive close-up orbiting the disappointed shooter clasping head
      const sa = this.missShooter;
      const frontAngle = sa.yaw + Math.sin(this.elapsed * 0.7) * 0.45;
      _camGoalPos.set(sa.x + Math.sin(frontAngle) * 3.1, 1.56, sa.z + Math.cos(frontAngle) * 3.1);
      _camGoalLook.set(sa.x, 1.38, sa.z);
      cam.position.x = damp(cam.position.x, _camGoalPos.x, 4.6, dt);
      cam.position.y = damp(cam.position.y, _camGoalPos.y, 4.6, dt);
      cam.position.z = damp(cam.position.z, _camGoalPos.z, 4.6, dt);
      _camLookCur.x = damp(_camLookCur.x, _camGoalLook.x, 6.0, dt);
      _camLookCur.y = damp(_camLookCur.y, _camGoalLook.y, 6.0, dt);
      _camLookCur.z = damp(_camLookCur.z, _camGoalLook.z, 6.0, dt);
      if (Math.abs(cam.fov - 38) > 0.1) {
        cam.fov = damp(cam.fov, 38, 5, dt);
        cam.updateProjectionMatrix();
      }
      cam.lookAt(_camLookCur);
      return;
    }

    if (this.phase === 'goal_celebration' && this.scorerAgent) {
      // Iconic PS5 close-up celebration orbit framing chest/face/hand gesture
      const sa = this.scorerAgent;
      const ang = this.elapsed * 0.42;
      _camGoalPos.set(sa.x + Math.sin(ang) * 3.6, 1.52, sa.z + Math.cos(ang) * 3.6);
      _camGoalLook.set(sa.x, 1.32, sa.z);
      cam.position.x = damp(cam.position.x, _camGoalPos.x, 4.5, dt);
      cam.position.y = damp(cam.position.y, _camGoalPos.y, 4.5, dt);
      cam.position.z = damp(cam.position.z, _camGoalPos.z, 4.5, dt);
      _camLookCur.x = damp(_camLookCur.x, _camGoalLook.x, 6.0, dt);
      _camLookCur.y = damp(_camLookCur.y, _camGoalLook.y, 6.0, dt);
      _camLookCur.z = damp(_camLookCur.z, _camGoalLook.z, 6.0, dt);
      if (Math.abs(cam.fov - 38) > 0.1) {
        cam.fov = damp(cam.fov, 38, 5, dt);
        cam.updateProjectionMatrix();
      }
      cam.lookAt(_camLookCur);
      return;
    }

    if (this.phase === 'warmup') {
      // Sweeping cinematic stadium showcase orbit framing pitch, crowd, roof trusses & floodlight beams
      const ang = this.elapsed * 0.14 + 0.62;
      _camGoalPos.set(Math.cos(ang) * 52, 13.5 + Math.sin(this.elapsed * 0.25) * 2.5, Math.sin(ang) * 34);
      _camGoalLook.set(6, 13.5, -14);
      cam.position.x = damp(cam.position.x, _camGoalPos.x, 2.2, dt);
      cam.position.y = damp(cam.position.y, _camGoalPos.y, 2.2, dt);
      cam.position.z = damp(cam.position.z, _camGoalPos.z, 2.2, dt);
      _camLookCur.x = damp(_camLookCur.x, _camGoalLook.x, 2.5, dt);
      _camLookCur.y = damp(_camLookCur.y, _camGoalLook.y, 2.5, dt);
      _camLookCur.z = damp(_camLookCur.z, _camGoalLook.z, 2.5, dt);
      cam.lookAt(_camLookCur);
      return;
    }

    const bx = this.ball.pos.x;
    const bz = this.ball.pos.z;
    const mode = this.settings.cameraMode;
    let targetFov = 45;

    if (mode === 'pro') {
      // Low dramatic Pro camera behind the active user player looking toward +X goal
      const a = this.activeAgent;
      _camGoalPos.set(a.x - 12.5, 5.8, a.z * 0.85);
      _camGoalLook.set(a.x + 14, 1.2, (a.z + bz) * 0.45);
      targetFov = 54;
    } else if (mode === 'coop') {
      // Wide tactical co-op broadcast angle
      _camGoalPos.set(clamp(bx * 0.68, -28, 28), 38, clamp(bz * 0.45 + 48, 36, 62));
      _camGoalLook.set(clamp(bx * 0.78, -36, 36), 0, clamp(bz * 0.55, -18, 18));
      targetFov = 44;
    } else {
      // Classic TV broadcast transmission angle
      _camGoalPos.set(clamp(bx * 0.78, -36, 36), 23.5, clamp(bz * 0.5 + 36, 26, 49));
      _camGoalLook.set(clamp(bx * 0.88, -42, 42), 0.5, clamp(bz * 0.62, -20, 20));
      targetFov = 44 + (this.activeAgent.state === 'sprint' ? 2.5 : 0);
    }

    cam.position.x = damp(cam.position.x, _camGoalPos.x, 4.2, dt);
    cam.position.y = damp(cam.position.y, _camGoalPos.y, 4.2, dt);
    cam.position.z = damp(cam.position.z, _camGoalPos.z, 4.2, dt);
    _camLookCur.x = damp(_camLookCur.x, _camGoalLook.x, 5.2, dt);
    _camLookCur.y = damp(_camLookCur.y, _camGoalLook.y, 5.2, dt);
    _camLookCur.z = damp(_camLookCur.z, _camGoalLook.z, 5.2, dt);

    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = damp(cam.fov, targetFov, 5, dt);
      cam.updateProjectionMatrix();
    }

    // Decaying trauma^2 camera shake on heavy strikes & goals
    const shake = this.camTrauma * this.camTrauma * 0.45;
    cam.lookAt(
      _camLookCur.x + Math.sin(this.elapsed * 43) * shake,
      _camLookCur.y + Math.cos(this.elapsed * 37) * shake,
      _camLookCur.z,
    );
  }

  private getDisplayClock(): { minute: number; second: number } {
    const halfDur = this.settings.halfMinutesReal * 60;
    const progress = clamp(this.halfElapsedReal / Math.max(10, halfDur), 0, 1);
    const totalMatchSec = progress * 45 * 60;
    const baseMin = this.half === 1 ? 0 : 45;
    return {
      minute: baseMin + Math.floor(totalMatchSec / 60),
      second: Math.floor(totalMatchSec % 60),
    };
  }

  private emitHud(): void {
    const a = this.activeAgent;
    const { minute, second } = this.getDisplayClock();
    const totalPoss = Math.max(0.1, this.homePossTime + this.awayPossTime);

    // Project active player's overhead point to viewport pixels (guarded by NDC z)
    _proj.set(a.x, 2.35, a.z).project(this.stadium.camera);
    const rect = this.stadium.renderer.domElement.getBoundingClientRect();
    const visible = _proj.z >= -1 && _proj.z <= 1;

    const introHomeLineup = this.agents.slice(0, 11).map((pl) => ({
      num: pl.profile.number,
      name: pl.profile.shortName,
      pos: pl.profile.position,
    }));
    const introAwayLineup = this.agents.slice(11, 22).map((pl) => ({
      num: pl.profile.number,
      name: pl.profile.shortName,
      pos: pl.profile.position,
    }));

    this.bus.emit('hud_update', {
      homeGoals: this.homeGoals,
      awayGoals: this.awayGoals,
      homeShort: this.homeClub.shortName,
      awayShort: this.awayClub.shortName,
      homeName: this.homeClub.name,
      awayName: this.awayClub.name,
      homeColor: this.homeClub.primaryColor,
      awayColor: this.awayClub.primaryColor,
      minute,
      second,
      half: this.half,
      activePlayerName: a.profile.shortName,
      activePlayerNumber: a.profile.number,
      activePlayerPos: a.profile.position,
      activeStamina: a.stamina,
      chargeRatio: this.chargeType === 'none' ? 0 : clamp(this.chargeTime / 0.85, 0, 1),
      chargeType: this.chargeType,
      screenPlayerX: rect.left + (_proj.x * 0.5 + 0.5) * rect.width,
      screenPlayerY: rect.top + (-_proj.y * 0.5 + 0.5) * rect.height,
      screenPlayerVisible: visible,
      possessionHomePct: Math.round((this.homePossTime / totalPoss) * 100),
      homeShots: this.homeShots,
      awayShots: this.awayShots,
      introActive: this.phase === 'intro_ceremony',
      introStage: this.introStage,
      introFormationLabel: `${this.tactics.formation} vs 4-3-3`,
      introHomeLineup,
      introAwayLineup,
      cornerActive: this.phase === 'corner_kick',
      cornerTeamSide: this.cornerTeamSide,
      cornerAimNorm: this.cornerAimNorm,
      missReactionActive: this.phase === 'miss_reaction',
      missPlayerName: this.missShooter?.profile.shortName,
      goalBanner: this.goalBanner,
      statusBanner: this.statusBanner,
    });
  }

  private emitRadar(): void {
    if (!this.radarCallback) return;
    for (let i = 0; i < 22; i++) {
      const a = this.agents[i];
      const r = this.radarPool[i];
      r.x = a.x;
      r.z = a.z;
      r.side = a.side;
      r.active = a === this.activeAgent;
      r.hasBall = a === this.ballOwner;
    }
    const rb = this.radarPool[22];
    rb.x = this.ball.pos.x;
    rb.z = this.ball.pos.z;
    rb.side = 'ball';
    this.radarCallback(this.radarPool);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    this.audio.dispose();
    this.stadium.dispose();
    this.bus.clear();
  }
}
