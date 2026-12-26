import * as THREE from 'three';
import { clamp, damp, solveTwoBoneLegIK, type TwoBoneIKResult, type Vec3Like } from './physics_core';
import type { PlayerAnimState, PlayerProfile, TeamSide } from './types';

// Shared scratch objects — strictly ZERO GC inside update()
const _targetWorld = new THREE.Vector3();
const _targetLocal = new THREE.Vector3();
const _headQuatTarget = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _ikOut: TwoBoneIKResult = { hipAngle: 0, kneeAngle: 0 };

interface FingerRig {
  proximal: THREE.Bone;
  distal: THREE.Bone;
  splay: number;
}

interface HandRig {
  wrist: THREE.Bone;
  fingers: FingerRig[]; // [thumb, index, middle, ring, pinky]
}

interface SharedGeometries {
  pelvis: THREE.LatheGeometry;
  torso: THREE.BufferGeometry;
  shoulderCap: THREE.SphereGeometry;
  neck: THREE.CylinderGeometry;
  head: THREE.BufferGeometry;
  ear: THREE.BufferGeometry;
  upperLip: THREE.TubeGeometry;
  lowerLip: THREE.TubeGeometry;
  teethArc: THREE.BoxGeometry;
  mouthCavity: THREE.BoxGeometry;
  eyeball: THREE.SphereGeometry;
  limbal: THREE.CircleGeometry;
  iris: THREE.CircleGeometry;
  pupil: THREE.CircleGeometry;
  catchlight: THREE.CircleGeometry;
  eyelid: THREE.SphereGeometry;
  lowerEyelid: THREE.SphereGeometry;
  brow: THREE.TubeGeometry;
  hairFade: THREE.BufferGeometry;
  hairTightTop: THREE.SphereGeometry;
  hairCurlSoft: THREE.SphereGeometry;
  hairBraid: THREE.TubeGeometry;
  hairLock: THREE.TubeGeometry;
  headband: THREE.TorusGeometry;
  upperArm: THREE.LatheGeometry;
  foreArm: THREE.LatheGeometry;
  wristTape: THREE.CylinderGeometry;
  palm: THREE.SphereGeometry;
  phalanxP: THREE.CapsuleGeometry;
  phalanxD: THREE.CapsuleGeometry;
  thigh: THREE.LatheGeometry;
  shin: THREE.LatheGeometry;
  sockBand: THREE.CylinderGeometry;
  footUpper: THREE.SphereGeometry;
  soleplate: THREE.BoxGeometry;
  toe: THREE.SphereGeometry;
  shadowDisc: THREE.CircleGeometry;
  selectRing: THREE.RingGeometry;
  chevron: THREE.ConeGeometry;
}

let sharedGeo: SharedGeometries | null = null;
let sharedShadowMat: THREE.MeshBasicMaterial | null = null;
const jerseyTexCache = new Map<string, THREE.CanvasTexture>();
const faceTexCache = new Map<string, THREE.CanvasTexture>();
const shortsTexCache = new Map<string, THREE.CanvasTexture>();
let sharedSkinRoughTex: THREE.CanvasTexture | null = null;
let sharedSkinBumpTex: THREE.CanvasTexture | null = null;

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pseudoRand(seed: number, i: number): number {
  let x = Math.imul(i + 1, 374761393) ^ Math.imul(seed + 17, 668265263);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

/**
 * High-resolution vertex-sculpted athletic human head (36x30)
 * Features integrated nose bridge/alae/tip, brow arch, recessed orbital eye sockets,
 * malar cheekbones, subtle philtrum, tapered smooth jawline, and defined chin.
 */
function buildSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.114, 36, 30);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Athletic cranium oval proportions
    y *= 1.19;
    z *= 1.07;
    x *= 0.96;

    // Gentle cranial dome taper at crown & temple flattening
    if (y > 0.02) {
      const t = clamp((y - 0.02) / 0.12, 0, 1);
      x *= 1.0 - t * 0.08;
    }
    if (Math.abs(x) > 0.078 && y > -0.01 && y < 0.075 && z > -0.02) {
      x *= 0.93;
    }

    // Smooth tapered athletic jawline & refined chin (no bulbous sphere!)
    if (y < 0.015) {
      const t = clamp((0.015 - y) / 0.15, 0, 1);
      const jawTaper = 1.0 - Math.pow(t, 1.35) * 0.34;
      x *= jawTaper;
      if (z > 0) {
        // Gentle forward chin & cheek fullness
        const chinCurve = Math.exp(-Math.pow((y + 0.095) / 0.036, 2)) * Math.exp(-Math.pow(x / 0.048, 2));
        z += chinCurve * 0.018;
      } else {
        // Occipital skull curve into neck
        z *= 1.0 - t * 0.24;
      }
    }

    // Front facial plane sculpture (+Z)
    if (z > 0.025) {
      const ax = Math.abs(x);

      // Brow ridge arch
      const browMask = Math.exp(-Math.pow((y - 0.044) / 0.018, 2)) * Math.exp(-Math.pow(ax / 0.068, 2.2));
      z += browMask * 0.010;

      // Subtle orbital eye socket recession (creates realistic shadow under brow!)
      const socketMask =
        Math.exp(-Math.pow((y - 0.020) / 0.018, 2)) *
        Math.exp(-Math.pow((ax - 0.037) / 0.020, 2));
      z -= socketMask * 0.014;

      // Sculpted malar cheekbones
      const cheekMask =
        Math.exp(-Math.pow((y + 0.008) / 0.026, 2)) *
        Math.exp(-Math.pow((ax - 0.056) / 0.024, 2));
      z += cheekMask * 0.011;
      x += Math.sign(x) * cheekMask * 0.004;

      // Integrated sculpted nose bridge, tip & nostril wings (alae)
      const bridgeMask =
        Math.exp(-Math.pow(x / 0.013, 2)) *
        clamp(1 - Math.abs(y - 0.008) / 0.038, 0, 1);
      z += bridgeMask * 0.022;

      const tipMask = Math.exp(-Math.pow(x / 0.016, 2) - Math.pow((y + 0.015) / 0.014, 2));
      z += tipMask * 0.024;
      y -= tipMask * 0.002;

      const alaMask = Math.exp(-Math.pow((ax - 0.016) / 0.010, 2) - Math.pow((y + 0.019) / 0.010, 2));
      z += alaMask * 0.012;

      // Subtle philtrum dimple directly above upper lip
      const philtrumMask = Math.exp(-Math.pow(x / 0.007, 2) - Math.pow((y + 0.034) / 0.010, 2));
      z -= philtrumMask * 0.004;

      // Subtle mouth mound curvature so sculpted lips sit flush and natural
      const mouthMound = Math.exp(-Math.pow(x / 0.040, 2) - Math.pow((y + 0.048) / 0.020, 2));
      z += mouthMound * 0.009;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Seamless organic sculpted ear geometry */
function buildSculptedEar(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.020, 12, 10);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.42;
    let y = pos.getY(i) * 1.38;
    let z = pos.getZ(i) * 0.72;
    if (y < 0) z *= 0.78;
    if (y > 0.005) z += 0.003;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * SINGLE CONTINUOUS organic sculpted human upper torso (waist -> ribcage -> broad pecs ->
 * sloped trapezius -> rounded neck collar opening).
 * Mapped with jersey UVs so the V-neck, collar trim, crest, and fabric flow unbroken
 * around real human shoulders — ZERO separate puffy donut collar!
 */
function buildSculptedTorsoGeometry(): THREE.BufferGeometry {
  const height = 0.535;
  const geo = new THREE.CylinderGeometry(1, 1, height, 40, 20, false);
  // Rotate first so (x, y, z) are final player-space coordinates:
  // +X/-X = shoulders, +Z = front chest (u=0.75), -Z = back spine (u=0.25)
  geo.rotateY(Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;

  // Smooth anatomical profile table: [ny, rx (half-width), rz (half-depth)]
  const profile: Array<[number, number, number]> = [
    [0.0, 0.156, 0.106],
    [0.2, 0.165, 0.112],
    [0.45, 0.186, 0.122],
    [0.68, 0.214, 0.134],
    [0.78, 0.222, 0.128],
    [0.85, 0.194, 0.114],
    [0.92, 0.132, 0.092],
    [0.97, 0.088, 0.078],
    [1.0, 0.068, 0.066],
  ];

  const sampleProfile = (ny: number): [number, number] => {
    for (let k = 0; k < profile.length - 1; k++) {
      const a = profile[k];
      const b = profile[k + 1];
      if (ny <= b[0]) {
        const u = clamp((ny - a[0]) / Math.max(0.0001, b[0] - a[0]), 0, 1);
        const s = u * u * (3 - 2 * u); // smoothstep interpolation for organic curves
        return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
      }
    }
    return [profile[profile.length - 1][1], profile[profile.length - 1][2]];
  };

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = clamp((y + height * 0.5) / height, 0, 1);
    const r = Math.hypot(x, z);

    if (r < 0.001) {
      // Cap center vertex (top neck opening dips slightly in front? keep centered)
      pos.setXYZ(i, 0, y + 0.025, 0);
      continue;
    }

    const dirX = x / r;
    const dirZ = z / r;
    const [rx, rz] = sampleProfile(ny);

    let nx = dirX * rx * r;
    let nz = dirZ * rz * r;

    // Slight rounding of cap radial rings
    if (ny > 0.999) {
      y -= Math.max(0, dirZ) * 0.012 * r;
    }

    // Subtle athletic pectoral fullness & center sternum groove on front chest (+Z)
    if (dirZ > 0 && ny > 0.48 && ny < 0.86) {
      const pecV = Math.sin(((ny - 0.48) / 0.38) * Math.PI);
      const pecH = 0.72 + 0.28 * Math.sin(clamp(Math.abs(dirX) / 0.85, 0, 1) * Math.PI);
      nz += pecV * pecH * dirZ * 0.013 * r;
      const sternum = Math.exp(-Math.pow(dirX / 0.16, 2));
      nz -= sternum * pecV * dirZ * 0.005 * r;
    }

    // Subtle upper-back shoulder blade contour (-Z)
    if (dirZ < 0 && ny > 0.48 && ny < 0.90) {
      const backV = Math.sin(((ny - 0.48) / 0.42) * Math.PI);
      nz += backV * dirZ * 0.008 * r;
    }

    // Realistic slight front collar scoop at neck base so collar hugs clavicle naturally
    if (ny > 0.84) {
      const collarT = (ny - 0.84) / 0.16;
      y -= Math.max(0, dirZ) * collarT * 0.016 * r;
      y += Math.max(0, -dirZ) * collarT * 0.006 * r;
    }

    // Lift slightly so local y = -0.24 aligns waist, local y = +0.295 meets neck base
    pos.setXYZ(i, nx, y + 0.025, nz);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Smooth continuous cranial hair dome — NO hard vertex clamping so ZERO vertical temple wires! */
function buildContouredHairCap(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.1165, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 0.968;
    const y = pos.getY(i) * 1.155;
    const z = pos.getZ(i) * 1.068;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function getSharedGeometries(): SharedGeometries {
  if (sharedGeo) return sharedGeo;

  // Cohesive athletic pelvis / shorts — continuous transition with torso & thighs
  const pelvisPts = [
    new THREE.Vector2(0.01, -0.15),
    new THREE.Vector2(0.156, -0.12),
    new THREE.Vector2(0.168, -0.02),
    new THREE.Vector2(0.164, 0.08),
    new THREE.Vector2(0.158, 0.16),
  ];
  const pelvis = new THREE.LatheGeometry(pelvisPts, 22);
  pelvis.scale(1.10, 1.0, 0.72);

  // Single continuous sculpted human torso with seamless sloped shoulders & collar rim
  const torso = buildSculptedTorsoGeometry();

  // Sculpted organic bicep/tricep upper arm (smoothly fills jersey sleeve!)
  const upperArmPts = [
    new THREE.Vector2(0.042, -0.28),
    new THREE.Vector2(0.050, -0.18),
    new THREE.Vector2(0.059, -0.09),
    new THREE.Vector2(0.064, -0.02),
    new THREE.Vector2(0.052, 0.03),
  ];
  const upperArm = new THREE.LatheGeometry(upperArmPts, 14);

  // Sculpted muscular forearm tapering naturally into athletic wrist
  const foreArmPts = [
    new THREE.Vector2(0.028, -0.26),
    new THREE.Vector2(0.034, -0.17),
    new THREE.Vector2(0.045, -0.07),
    new THREE.Vector2(0.042, 0.01),
  ];
  const foreArm = new THREE.LatheGeometry(foreArmPts, 14);

  // Sculpted muscular thigh (quadriceps curve + knee taper)
  const thighPts = [
    new THREE.Vector2(0.062, -0.42),
    new THREE.Vector2(0.072, -0.32),
    new THREE.Vector2(0.094, -0.17),
    new THREE.Vector2(0.104, -0.05),
    new THREE.Vector2(0.090, 0.03),
  ];
  const thigh = new THREE.LatheGeometry(thighPts, 14);
  thigh.scale(0.96, 1.0, 1.05);

  // Sculpted athletic calf / shin with realistic gastrocnemius curve
  const shinPts = [
    new THREE.Vector2(0.043, -0.42),
    new THREE.Vector2(0.050, -0.33),
    new THREE.Vector2(0.070, -0.19),
    new THREE.Vector2(0.074, -0.11),
    new THREE.Vector2(0.061, -0.02),
  ];
  const shin = new THREE.LatheGeometry(shinPts, 14);
  shin.scale(0.95, 1.0, 1.06);

  // Refined natural Cupid's bow upper lip & softly rounded lower lip
  const upperLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.024, -0.0018, -0.0075),
    new THREE.Vector3(-0.012, 0.0018, 0.0012),
    new THREE.Vector3(-0.005, 0.0038, 0.0042),
    new THREE.Vector3(0.0, 0.0019, 0.0050),
    new THREE.Vector3(0.005, 0.0038, 0.0042),
    new THREE.Vector3(0.012, 0.0018, 0.0012),
    new THREE.Vector3(0.024, -0.0018, -0.0075),
  ]);
  const upperLip = new THREE.TubeGeometry(upperLipCurve, 20, 0.0046, 8, false);

  const lowerLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.021, 0.0012, -0.0068),
    new THREE.Vector3(-0.010, -0.0020, 0.0022),
    new THREE.Vector3(0.0, -0.0032, 0.0048),
    new THREE.Vector3(0.010, -0.0020, 0.0022),
    new THREE.Vector3(0.021, 0.0012, -0.0068),
  ]);
  const lowerLip = new THREE.TubeGeometry(lowerLipCurve, 18, 0.0056, 8, false);

  // Calm naturally arched human eyebrows
  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.021, -0.0015, -0.004),
    new THREE.Vector3(-0.007, 0.0024, 0.0022),
    new THREE.Vector3(0.008, 0.0028, 0.0012),
    new THREE.Vector3(0.021, -0.0012, -0.0055),
  ]);
  const brow = new THREE.TubeGeometry(browCurve, 14, 0.0040, 6, false);

  // Sleek curved cornrow braid tube template
  const braidCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.058, 0.088),
    new THREE.Vector3(0, 0.118, 0.056),
    new THREE.Vector3(0, 0.136, -0.005),
    new THREE.Vector3(0, 0.104, -0.084),
    new THREE.Vector3(0, 0.032, -0.118),
    new THREE.Vector3(0, -0.038, -0.122),
  ]);
  const hairBraid = new THREE.TubeGeometry(braidCurve, 20, 0.0115, 7, false);

  // Smooth swept side-part / crown flow lock hugging scalp naturally (NO jagged forehead spikes)
  const lockCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.118, 0.008),
    new THREE.Vector3(0.016, 0.108, 0.056),
    new THREE.Vector3(0.038, 0.082, 0.088),
    new THREE.Vector3(0.056, 0.048, 0.092),
  ]);
  const hairLock = new THREE.TubeGeometry(lockCurve, 12, 0.0135, 7, false);

  const phalanxP = new THREE.CapsuleGeometry(0.0068, 0.020, 4, 6);
  phalanxP.translate(0, -0.016, 0);
  const phalanxD = new THREE.CapsuleGeometry(0.0056, 0.016, 4, 6);
  phalanxD.translate(0, -0.013, 0);

  const palm = new THREE.SphereGeometry(0.038, 10, 8);
  palm.scale(0.98, 1.12, 0.42);

  const footUpper = new THREE.SphereGeometry(0.052, 12, 10);
  footUpper.scale(0.92, 0.62, 1.95);
  footUpper.translate(0, -0.026, 0.055);
  const soleplate = new THREE.BoxGeometry(0.088, 0.016, 0.21);
  soleplate.translate(0, -0.052, 0.055);
  const toe = new THREE.SphereGeometry(0.044, 10, 8);
  toe.scale(0.96, 0.54, 1.15);
  toe.translate(0, -0.018, 0.035);

  const shadowDisc = new THREE.CircleGeometry(0.58, 18);
  shadowDisc.rotateX(-Math.PI / 2);

  const selectRing = new THREE.RingGeometry(0.62, 0.84, 28);
  selectRing.rotateX(-Math.PI / 2);

  const chevron = new THREE.ConeGeometry(0.18, 0.34, 4);
  chevron.rotateX(Math.PI);

  sharedGeo = {
    pelvis,
    torso,
    shoulderCap: new THREE.SphereGeometry(0.064, 14, 12),
    neck: new THREE.CylinderGeometry(0.051, 0.065, 0.132, 20),
    head: buildSculptedHeadGeometry(),
    ear: buildSculptedEar(),
    upperLip,
    lowerLip,
    teethArc: new THREE.BoxGeometry(0.026, 0.0045, 0.006),
    mouthCavity: new THREE.BoxGeometry(0.032, 0.009, 0.008),
    eyeball: new THREE.SphereGeometry(0.0158, 16, 12),
    limbal: new THREE.CircleGeometry(0.0112, 18),
    iris: new THREE.CircleGeometry(0.0098, 18),
    pupil: new THREE.CircleGeometry(0.0056, 14),
    catchlight: new THREE.CircleGeometry(0.0020, 8),
    eyelid: new THREE.SphereGeometry(0.0172, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    lowerEyelid: new THREE.SphereGeometry(0.0170, 16, 8, 0, Math.PI * 2, Math.PI * 0.72, Math.PI * 0.28),
    brow,
    hairFade: buildContouredHairCap(),
    hairTightTop: new THREE.SphereGeometry(0.114, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.44),
    hairCurlSoft: new THREE.SphereGeometry(0.021, 8, 7),
    hairBraid,
    hairLock,
    headband: new THREE.TorusGeometry(0.109, 0.0044, 8, 32),
    upperArm,
    foreArm,
    wristTape: new THREE.CylinderGeometry(0.037, 0.036, 0.05, 12),
    palm,
    phalanxP,
    phalanxD,
    thigh,
    shin,
    sockBand: new THREE.CylinderGeometry(0.068, 0.064, 0.052, 14),
    footUpper,
    soleplate,
    toe,
    shadowDisc,
    selectRing,
    chevron,
  };
  return sharedGeo;
}

function getContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (sharedShadowMat) return sharedShadowMat;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.52)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  sharedShadowMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  return sharedShadowMat;
}

/** High-resolution 512x256 procedural jersey texture with separate FRONT and BACK panels */
function getJerseyTexture(
  primary: string,
  secondary: string,
  number: number,
  playerName: string,
  isReferee: boolean,
): THREE.CanvasTexture {
  const key = `${primary}|${secondary}|${number}|${playerName}|${isReferee ? 1 : 0}`;
  const cached = jerseyTexCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const isLight = ['#f8fafc', '#f1f5f9', '#facc15', '#eab308', '#fef08a', '#e2e8f0'].includes(primary.toLowerCase());
  const fg = isLight ? '#0f172a' : '#f8fafc';
  const strokeFg = isLight ? '#f8fafc' : '#060a10';

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // Subtle knit athletic micro-weave
  ctx.fillStyle = 'rgba(0,0,0,0.045)';
  for (let x = 0; x < w; x += 6) {
    ctx.fillRect(x, 0, 2, h);
  }
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0.10)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.20)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp collar & subtle side seam bands
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, w, 16);
  ctx.fillRect(0, 0, 12, h);
  ctx.fillRect(247, 0, 18, h);
  ctx.fillRect(500, 0, 12, h);

  const backX = 128;
  const frontX = 384;

  if (isReferee) {
    ctx.strokeStyle = '#d9f94e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(frontX - 18, 12);
    ctx.lineTo(frontX, 58);
    ctx.lineTo(frontX + 18, 12);
    ctx.stroke();

    // Card pocket + yellow & red cards
    ctx.fillStyle = '#18202c';
    ctx.fillRect(frontX + 16, 62, 42, 48);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(frontX + 16, 62, 42, 48);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(frontX + 20, 52, 16, 18);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(frontX + 38, 55, 15, 15);

    ctx.fillStyle = '#d9f94e';
    ctx.beginPath();
    ctx.arc(frontX - 36, 78, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#070b11';
    ctx.font = '800 10px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FIFA', frontX - 36, 74);
    ctx.fillText('REF', frontX - 36, 84);

    ctx.fillStyle = '#d9f94e';
    ctx.fillRect(10, 0, 8, h);
    ctx.fillRect(250, 0, 12, h);
    ctx.fillRect(494, 0, 8, h);

    ctx.fillStyle = 'rgba(217,249,78,0.86)';
    ctx.font = '800 22px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ÁRBITRO', backX, 66);
  } else {
    // Front V-collar hugging right below the curved collar trim
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(frontX - 30, 10);
    ctx.lineTo(frontX, 54);
    ctx.lineTo(frontX + 30, 10);
    ctx.stroke();

    // Subtle modern athletic diagonal weave stripe
    ctx.fillStyle = isLight ? 'rgba(15,23,42,0.05)' : 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    ctx.moveTo(frontX - 70, 0);
    ctx.lineTo(frontX - 22, 0);
    ctx.lineTo(frontX + 68, h);
    ctx.lineTo(frontX + 18, h);
    ctx.closePath();
    ctx.fill();

    // Club crest shield on left chest (high contrast even on dark GK kits!)
    const secLum = secondary.toLowerCase();
    const isDarkSec = ['#111827', '#0f172a', '#0c1118', '#090f18', '#000000'].includes(secLum);
    ctx.fillStyle = isDarkSec ? '#1e293b' : secondary;
    ctx.beginPath();
    ctx.arc(frontX + 38, 86, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f5c542';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = isDarkSec || !isLight ? '#f8fafc' : '#0f172a';
    ctx.font = '900 11px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FC', frontX + 38, 87);

    // Small manufacturer mark on right chest
    ctx.fillStyle = fg;
    ctx.font = '800 12px "Barlow Condensed", sans-serif';
    ctx.fillText('27', frontX - 38, 88);

    // Crisp front sponsor wordmark
    ctx.fillStyle = isLight ? '#0f172a' : 'rgba(255,255,255,0.95)';
    ctx.font = '800 28px "Barlow Condensed", sans-serif';
    ctx.fillText('MONUMENTAL', frontX, 140);
    ctx.font = '700 13px "Barlow Condensed", sans-serif';
    ctx.globalAlpha = 0.78;
    ctx.fillText('AIRWAYS · 2027', frontX, 160);
    ctx.globalAlpha = 1;

    // Back: Player Name & BIG bold squad number
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    ctx.font = '800 26px "Barlow Condensed", sans-serif';
    ctx.fillText((playerName || 'PRO').toUpperCase().slice(0, 11), backX, 78);

    ctx.font = '900 108px "Barlow Condensed", sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeStyle = strokeFg;
    ctx.strokeText(String(number), backX, 164);
    ctx.fillStyle = fg;
    ctx.fillText(String(number), backX, 164);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  jerseyTexCache.set(key, tex);
  return tex;
}

/** Procedural T-zone skin roughness map (dewy forehead/nose/cheekbone sheen, soft matte temples/jaw) */
function getSkinRoughnessMap(): THREE.CanvasTexture {
  if (sharedSkinRoughTex) return sharedSkinRoughTex;
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#a0a0a0'; // ~0.63 base matte skin roughness
  ctx.fillRect(0, 0, w, h);

  const fx = 64;
  // Dewy highlights on forehead, nose bridge, cheekbones & lower lip
  const spots: Array<[number, number, number, string]> = [
    [fx, 86, 36, 'rgba(85,85,85,0.65)'],
    [fx, 130, 14, 'rgba(65,65,65,0.75)'],
    [fx - 20, 136, 18, 'rgba(95,95,95,0.55)'],
    [fx + 20, 136, 18, 'rgba(95,95,95,0.55)'],
    [fx, 158, 12, 'rgba(68,68,68,0.8)'],
  ];
  for (const [sx, sy, sr, col] of spots) {
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(160,160,160,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  const tex = new THREE.CanvasTexture(c);
  sharedSkinRoughTex = tex;
  return tex;
}

/** Subtle organic micro-pore bump map so studio light feels like real human skin */
function getSkinBumpMap(): THREE.CanvasTexture {
  if (sharedSkinBumpTex) return sharedSkinBumpTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const px = (i * 73) % 256;
    const py = (i * 137) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(px, py, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  sharedSkinBumpTex = tex;
  return tex;
}

/**
 * 512x512 Photorealistic Face Albedo Texture inspired by PS5 EA FC player scans:
 * Warm athletic complexion, realistic cheek blush, recessed tear-trough AO, nasal ala shadows,
 * soft upper lash shade, painted vermilion lip feathering, tapered burst-fade sideburns, and
 * natural feathered beard/mustache/goatee variations matching the user's reference photos.
 */
function getFaceTexture(skinTone: string, hairColor: string, seed: number): THREE.CanvasTexture {
  const beardStyle = seed % 4; // 0 = clean-shaven, 1 = subtle stubble, 2 = mustache+goatee (Ref 3!), 3 = full sculpted beard (Ref 2!)
  const key = `${skinTone}|${hairColor}|${beardStyle}`;
  const cached = faceTexCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = skinTone;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical subsurface warmth gradient
  const topGrad = ctx.createLinearGradient(0, 0, 0, h);
  topGrad.addColorStop(0, 'rgba(18,12,10,0.22)');
  topGrad.addColorStop(0.24, 'rgba(255,244,234,0.08)');
  topGrad.addColorStop(0.74, 'rgba(0,0,0,0)');
  topGrad.addColorStop(1, 'rgba(28,14,10,0.26)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, h);

  // Front face center on SphereGeometry: u=0.25 -> fx = 128
  const fx = 128;

  // Forehead, nose bridge & chin natural specular highlights
  const fGlow = ctx.createRadialGradient(fx, 168, 6, fx, 168, 70);
  fGlow.addColorStop(0, 'rgba(255,242,228,0.24)');
  fGlow.addColorStop(1, 'rgba(255,242,228,0)');
  ctx.fillStyle = fGlow;
  ctx.fillRect(0, 0, w, h);

  const nGlow = ctx.createRadialGradient(fx, 250, 2, fx, 250, 24);
  nGlow.addColorStop(0, 'rgba(255,244,234,0.32)');
  nGlow.addColorStop(1, 'rgba(255,244,234,0)');
  ctx.fillStyle = nGlow;
  ctx.fillRect(0, 0, w, h);

  // Healthy warm athletic cheek & cheekbone blush (matches Ref Image 1!)
  for (const dx of [-42, 42]) {
    const blush = ctx.createRadialGradient(fx + dx, 272, 6, fx + dx, 272, 44);
    blush.addColorStop(0, 'rgba(212, 82, 68, 0.22)');
    blush.addColorStop(1, 'rgba(212, 82, 68, 0)');
    ctx.fillStyle = blush;
    ctx.fillRect(0, 0, w, h);
  }

  // Realistic recessed orbital AO + soft lower-eyelid rim shadow + nasal bridge flank shading
  for (const dx of [-32, 32]) {
    const eyeAO = ctx.createRadialGradient(fx + dx, 226, 4, fx + dx, 226, 28);
    eyeAO.addColorStop(0, 'rgba(34, 16, 12, 0.30)');
    eyeAO.addColorStop(1, 'rgba(34, 16, 12, 0)');
    ctx.fillStyle = eyeAO;
    ctx.fillRect(0, 0, w, h);

    // Soft feathered lash shadow hugging the orbital rim
    ctx.strokeStyle = 'rgba(22, 13, 10, 0.34)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(fx + dx, 226, 17, 10, 0, Math.PI * 1.14, Math.PI * 1.86);
    ctx.stroke();
  }

  // Subtle sculpted nose sides & soft philtrum dimple
  for (const dx of [-13, 13]) {
    const nSide = ctx.createLinearGradient(fx + dx, 225, fx + dx * 0.4, 225);
    nSide.addColorStop(0, 'rgba(40, 18, 12, 0.14)');
    nSide.addColorStop(1, 'rgba(40, 18, 12, 0)');
    ctx.fillStyle = nSide;
    ctx.fillRect(fx + (dx < 0 ? -18 : 6), 224, 12, 46);
  }
  const philtrum = ctx.createRadialGradient(fx, 294, 1, fx, 294, 10);
  philtrum.addColorStop(0, 'rgba(42, 18, 14, 0.22)');
  philtrum.addColorStop(1, 'rgba(42, 18, 14, 0)');
  ctx.fillStyle = philtrum;
  ctx.fillRect(fx - 12, 282, 24, 22);

  // Subtle nostril depth shadows directly under sculpted tip
  for (const dx of [-9, 9]) {
    ctx.fillStyle = 'rgba(26, 10, 8, 0.42)';
    ctx.beginPath();
    ctx.ellipse(fx + dx, 274, 5.2, 3.2, dx < 0 ? -0.32 : 0.32, 0, Math.PI * 2);
    ctx.fill();
  }

  // Painted feathered human lip halo & natural oral crease blending into 3D sculpted lips
  const lipHalo = ctx.createRadialGradient(fx, 310, 3, fx, 310, 30);
  lipHalo.addColorStop(0, 'rgba(170, 74, 72, 0.38)');
  lipHalo.addColorStop(1, 'rgba(170, 74, 72, 0)');
  ctx.fillStyle = lipHalo;
  ctx.fillRect(fx - 34, 284, 68, 52);

  // Soft chin cleft & lower-lip shadow crease (instant human realism!)
  const chinShade = ctx.createRadialGradient(fx, 331, 2, fx, 331, 18);
  chinShade.addColorStop(0, 'rgba(48, 22, 16, 0.26)');
  chinShade.addColorStop(1, 'rgba(48, 22, 16, 0)');
  ctx.fillStyle = chinShade;
  ctx.fillRect(fx - 22, 316, 44, 30);

  // Smooth burst-fade temple & nape shading blending into skin naturally
  for (const sx of [-1, 1]) {
    const fade = ctx.createRadialGradient(fx + sx * 92, 198, 10, fx + sx * 92, 206, 56);
    fade.addColorStop(0, hairColor);
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = fade;
    ctx.fillRect(0, 120, w, 155);
  }
  ctx.globalAlpha = 1;

  // Natural feathered hair-stroke facial hair using pseudo-random distribution (ZERO diagonal banding!)
  const drawSoftShade = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / Math.max(1, rx));
    const g = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
    g.addColorStop(0, hairColor);
    g.addColorStop(0.68, hairColor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  const drawHairStrokes = (
    count: number,
    salt: number,
    fn: (r1: number, r2: number, r3: number) => [number, number, number, number, number],
  ) => {
    ctx.strokeStyle = hairColor;
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const r1 = pseudoRand(salt, i * 3);
      const r2 = pseudoRand(salt, i * 3 + 1);
      const r3 = pseudoRand(salt, i * 3 + 2);
      const [sx, sy, len, ang, alpha] = fn(r1, r2, r3);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  if (beardStyle === 1) {
    // Subtle athletic jawline stubble
    drawSoftShade(fx, 352, 54, 24, 0.14);
    drawHairStrokes(260, seed + 11, (r1, r2, r3) => {
      const sx = fx + (r1 - 0.5) * 108;
      const edge = Math.abs(r1 - 0.5) * 2;
      const sy = 334 + (1 - edge) * 12 + r2 * 26;
      return [sx, sy, 2.4 + r3 * 1.4, Math.PI * 0.5 + (r1 - 0.5) * 0.25, 0.18 + r3 * 0.08];
    });
  } else if (beardStyle === 2) {
    // Soft groomed mustache + rounded chin goatee (Ref Image 3 — zero diagonal banding!)
    drawSoftShade(fx - 12, 297, 17, 7, 0.26);
    drawSoftShade(fx + 12, 297, 17, 7, 0.26);
    drawSoftShade(fx, 344, 23, 18, 0.34);
    drawHairStrokes(140, seed + 23, (r1, r2, r3) => {
      const sx = fx + (r1 - 0.5) * 54;
      const sy = 294 + Math.abs(r1 - 0.5) * 10 + (r2 - 0.5) * 6;
      return [sx, sy, 2.8 + r3 * 1.5, Math.PI * 0.5 + (r1 - 0.5) * 0.55, 0.28 + r3 * 0.16];
    });
    drawHairStrokes(190, seed + 37, (r1, r2, r3) => {
      const angle = r1 * Math.PI * 2;
      const rad = Math.sqrt(r2);
      const sx = fx + Math.cos(angle) * rad * 24;
      const sy = 344 + Math.sin(angle) * rad * 18;
      return [sx, sy, 3.0 + r3 * 1.8, Math.PI * 0.5 + (sx - fx) * 0.008, 0.28 + r3 * 0.18];
    });
  } else if (beardStyle === 3) {
    // Full groomed sculpted Spanish footballer beard (Ref Image 2 — Isco!)
    drawSoftShade(fx - 13, 297, 19, 8, 0.32);
    drawSoftShade(fx + 13, 297, 19, 8, 0.32);
    drawSoftShade(fx, 348, 60, 32, 0.38);
    drawHairStrokes(180, seed + 53, (r1, r2, r3) => {
      const sx = fx + (r1 - 0.5) * 60;
      const sy = 294 + Math.abs(r1 - 0.5) * 12 + (r2 - 0.5) * 7;
      return [sx, sy, 3.2 + r3 * 1.6, Math.PI * 0.5 + (r1 - 0.5) * 0.5, 0.34 + r3 * 0.18];
    });
    drawHairStrokes(520, seed + 71, (r1, r2, r3) => {
      const t = r1;
      const edge = Math.abs(t - 0.5) * 2;
      const sx = fx + (t - 0.5) * 122;
      const sy = 310 + (1 - edge) * 20 + r2 * (46 + (1 - edge) * 10);
      return [sx, sy, 3.6 + r3 * 2.2, Math.PI * 0.5 + (t - 0.5) * 0.32, 0.30 + r3 * 0.18];
    });
  }

  // Fine natural skin pore grain
  ctx.fillStyle = 'rgba(0,0,0,0.024)';
  for (let i = 0; i < 900; i++) {
    const px = (i * 97 + seed * 17) % w;
    const py = (i * 53 + seed * 29) % h;
    ctx.fillRect(px, py, 2, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  faceTexCache.set(key, tex);
  return tex;
}

function getShortsTexture(color: string, stripeColor: string): THREE.CanvasTexture {
  const key = `${color}|${stripeColor}`;
  const cached = shortsTexCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 64);
  // Subtle crisp outer-side stripes ONLY (clean front/back)
  ctx.fillStyle = stripeColor;
  ctx.fillRect(28, 0, 7, 64);
  ctx.fillRect(92, 0, 7, 64);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 56, 128, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  shortsTexCache.set(key, tex);
  return tex;
}

export interface PlayerRigOptions {
  profile: PlayerProfile;
  side: TeamSide;
  primaryColor: string;
  secondaryColor: string;
  gkColor: string;
  castShadow: boolean;
  isReferee?: boolean;
  hairStyle?: number;
}

export interface RigUpdateInput {
  dt: number;
  elapsed: number;
  speed: number;
  maxSpeed: number;
  turnRate: number;
  decelerating: boolean;
  stamina: number;
  state: PlayerAnimState;
  stateTime: number;
  pointingForPass: boolean;
  impactGrimace: number;
  lookTarget: Vec3Like;
  diveDir: number;
  diveHeight?: number;
  kickLeg: 'right' | 'left';
}

const FEMUR_LEN = 0.42;
const TIBIA_LEN = 0.42;
const HIP_BASE_Y = 0.90;

/**
 * Next-Gen Ultra-Sculpted Humanoid PlayerRig built strictly with THREE.Bone and THREE.Group:
 * - High-res sculpted oval head (nose bridge/wings/tip, orbital sockets, cheekbones, tapered chin)
 * - Sculpted Cupid's bow upper lip, full lower lip, teeth arch & realistic blinking layered eyes
 * - 5 reference-inspired hairstyles (skin fade, curly fade, cornrow braids, parted flow + headband, forward fringe)
 * - Seamless trapezius shoulder slope uniting neck to broad athletic torso & contoured muscles
 * - Unmistakable FIFA Referee kit (black/volt, cards pocket, spray can, earpiece, whistle, no back number)
 */
export class PlayerRig {
  readonly root = new THREE.Group();
  readonly profile: PlayerProfile;
  readonly side: TeamSide;
  readonly isReferee: boolean;

  private pelvis: THREE.Bone;
  private spine: THREE.Bone;
  private neck: THREE.Bone;
  private headBone: THREE.Bone;
  private eyeL: THREE.Group;
  private eyeR: THREE.Group;
  private eyelidL: THREE.Mesh;
  private eyelidR: THREE.Mesh;
  private browL: THREE.Mesh;
  private browR: THREE.Mesh;
  private jaw: THREE.Bone;

  private shoulderL: THREE.Bone;
  private elbowL: THREE.Bone;
  private handL: HandRig;
  private shoulderR: THREE.Bone;
  private elbowR: THREE.Bone;
  private handR: HandRig;

  private hipL: THREE.Bone;
  private kneeL: THREE.Bone;
  private ankleL: THREE.Bone;
  private toeL: THREE.Bone;

  private hipR: THREE.Bone;
  private kneeR: THREE.Bone;
  private ankleR: THREE.Bone;
  private toeR: THREE.Bone;

  private jerseyMat: THREE.MeshStandardMaterial;
  private sleeveMat: THREE.MeshStandardMaterial;
  private shortsMat: THREE.MeshStandardMaterial;
  private socksMat: THREE.MeshStandardMaterial;
  private skinMat: THREE.MeshStandardMaterial;
  private faceMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial;
  private hairGroup: THREE.Group;
  private selectRing: THREE.Mesh;
  private chevron: THREE.Mesh;

  private stridePhase = 0;
  private blendLean = 0;
  private blendBank = 0;
  private blendCrouch = 0;
  private blendFist = 0;
  private blendSpread = 0;
  private blendPoint = 0;
  private blendMouth = 0;
  private blendBrow = 0;
  private blendDive = 0;
  private blendTackle = 0;
  private isActive = false;
  private heightScale = 1;
  private blinkSeed = 0;
  private rigSeed = 0;
  private hairStyleOverride?: number;

  constructor(opts: PlayerRigOptions) {
    this.profile = opts.profile;
    this.side = opts.side;
    this.isReferee = Boolean(opts.isReferee);
    this.hairStyleOverride = opts.hairStyle;
    this.rigSeed = hashString(opts.profile.id + opts.profile.shortName);
    this.blinkSeed = (this.rigSeed % 100) * 0.07;

    const g = getSharedGeometries();
    const isGk = !this.isReferee && opts.profile.position === 'POR';
    const kitPrimary = this.isReferee ? '#0c1118' : isGk ? opts.gkColor : opts.primaryColor;
    const kitSecondary = this.isReferee ? '#d9f94e' : isGk ? '#111827' : opts.secondaryColor;

    this.jerseyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getJerseyTexture(kitPrimary, kitSecondary, this.isReferee ? 0 : opts.profile.number, opts.profile.shortName, this.isReferee),
      roughness: 0.62,
      metalness: 0.04,
    });
    this.sleeveMat = new THREE.MeshStandardMaterial({
      color: kitPrimary,
      roughness: 0.64,
      metalness: 0.04,
    });
    this.shortsMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getShortsTexture(this.isReferee ? '#0a0e14' : kitSecondary, this.isReferee ? '#d9f94e' : kitPrimary),
      roughness: 0.72,
      metalness: 0.03,
    });
    this.socksMat = new THREE.MeshStandardMaterial({
      color: this.isReferee ? '#0f141c' : kitPrimary,
      roughness: 0.78,
      metalness: 0.02,
    });
    const skinRough = getSkinRoughnessMap();
    const skinBump = getSkinBumpMap();
    this.skinMat = new THREE.MeshStandardMaterial({
      color: opts.profile.skinTone || '#d8a581',
      roughness: 0.58,
      metalness: 0.02,
      bumpMap: skinBump,
      bumpScale: 0.0018,
    });
    this.faceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getFaceTexture(opts.profile.skinTone || '#d8a581', opts.profile.hairColor || '#1a1412', this.rigSeed),
      roughnessMap: skinRough,
      roughness: 0.88,
      metalness: 0.02,
      bumpMap: skinBump,
      bumpScale: 0.0022,
    });
    this.hairMat = new THREE.MeshStandardMaterial({
      color: opts.profile.hairColor || '#1c1512',
      roughness: 0.90,
      metalness: 0.03,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: this.isReferee ? '#111827' : isGk ? '#f8fafc' : opts.side === 'home' ? '#0ea5e9' : '#f5c542',
      roughness: 0.24,
      metalness: 0.28,
    });
    const soleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.15 });
    const gloveMat = isGk
      ? new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.48 })
      : this.skinMat;

    // Ground contact shadow
    const shadow = new THREE.Mesh(g.shadowDisc, getContactShadowMaterial());
    shadow.position.y = 0.016;
    this.root.add(shadow);

    // Active-player selection ring + overhead chevron
    const ringMat = new THREE.MeshBasicMaterial({
      color: opts.side === 'home' ? 0x2ef296 : 0xf43f5e,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.selectRing = new THREE.Mesh(g.selectRing, ringMat);
    this.selectRing.position.y = 0.025;
    this.selectRing.visible = false;
    this.root.add(this.selectRing);

    this.chevron = new THREE.Mesh(g.chevron, new THREE.MeshBasicMaterial({ color: 0x2ef296 }));
    this.chevron.position.y = 2.28;
    this.chevron.visible = false;
    this.root.add(this.chevron);

    // Skeleton root scaled to player's realistic height (baseline 1.80m)
    const bodyGroup = new THREE.Group();
    this.heightScale = clamp(opts.profile.height / 1.8, 0.92, 1.1);
    bodyGroup.scale.setScalar(this.heightScale);
    this.root.add(bodyGroup);

    // Pelvis (sculpted shorts)
    this.pelvis = new THREE.Bone();
    this.pelvis.position.set(0, HIP_BASE_Y, 0);
    bodyGroup.add(this.pelvis);

    const pelvisMesh = new THREE.Mesh(g.pelvis, this.shortsMat);
    pelvisMesh.castShadow = opts.castShadow;
    this.pelvis.add(pelvisMesh);

    // Referee vanishing spray can clipped to right hip
    if (this.isReferee) {
      const sprayMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.2 });
      const spray = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.11, 10), sprayMat);
      spray.position.set(0.18, 0.02, -0.02);
      this.pelvis.add(spray);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.023, 0.023, 0.026, 10),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 }),
      );
      cap.position.set(0.18, 0.082, -0.02);
      this.pelvis.add(cap);
    }

    // Spine / Single Continuous Sculpted Athletic Torso (seamless sloped shoulders & hugging collar!)
    this.spine = new THREE.Bone();
    this.spine.position.set(0, 0.08, 0);
    this.pelvis.add(this.spine);

    const torsoMesh = new THREE.Mesh(g.torso, this.jerseyMat);
    torsoMesh.position.y = 0.23;
    torsoMesh.castShadow = opts.castShadow;
    this.spine.add(torsoMesh);

    // Referee lanyard & metallic silver whistle at chest
    if (this.isReferee) {
      const lanyardMat = new THREE.MeshBasicMaterial({ color: '#111827' });
      const lanyard = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.005, 5, 16, Math.PI), lanyardMat);
      lanyard.rotation.x = Math.PI * 0.42;
      lanyard.position.set(0, 0.45, 0.082);
      this.spine.add(lanyard);

      const whistle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.014, 0.044, 10),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.92, roughness: 0.14 }),
      );
      whistle.rotation.z = Math.PI / 2;
      whistle.position.set(0, 0.34, 0.16);
      this.spine.add(whistle);
    }

    // Neck & Ultra-Sculpted Head
    this.neck = new THREE.Bone();
    this.neck.position.set(0, 0.495, 0.002);
    this.spine.add(this.neck);

    const neckMesh = new THREE.Mesh(g.neck, this.skinMat);
    neckMesh.position.y = 0.042;
    neckMesh.castShadow = opts.castShadow;
    this.neck.add(neckMesh);

    this.headBone = new THREE.Bone();
    this.headBone.position.set(0, 0.148, 0.008);
    this.neck.add(this.headBone);

    const headMesh = new THREE.Mesh(g.head, this.faceMat);
    headMesh.castShadow = opts.castShadow;
    this.headBone.add(headMesh);

    // Sculpted Ears
    for (const s of [-1, 1] as const) {
      const ear = new THREE.Mesh(g.ear, this.skinMat);
      ear.position.set(s * 0.108, 0.006, -0.006);
      ear.rotation.y = s * -0.18;
      this.headBone.add(ear);
    }

    // Referee earpiece behind right ear
    if (this.isReferee) {
      const earpiece = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.036, 0.022),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35 }),
      );
      earpiece.position.set(0.115, 0.014, -0.018);
      this.headBone.add(earpiece);
    }

    // 5 Reference-Inspired Realistic Hairstyles (NO spiky spheres!)
    this.hairGroup = new THREE.Group();
    this.headBone.add(this.hairGroup);
    const chosenHair = this.hairStyleOverride ?? (this.rigSeed % 5);
    this.buildHairstyle(g, chosenHair);

    // Multi-Layer Realistic Human Eyes (Almond shape, soft sclera, dark limbal ring, rich iris, upper + lower lids)
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xdbe2e8 });
    const limbalMat = new THREE.MeshBasicMaterial({ color: 0x16110e });
    const irisColors = [0x3e2718, 0x241710, 0x543c24, 0x2f4d43, 0x405c72];
    const irisMat = new THREE.MeshBasicMaterial({ color: irisColors[this.rigSeed % irisColors.length] });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x050608 });
    const catchMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    const buildEye = (sx: number): { group: THREE.Group; lid: THREE.Mesh } => {
      const eg = new THREE.Group();
      // Slightly deeper inside sculpted orbital sockets for calm focused gaze
      eg.position.set(sx * 0.036, 0.021, 0.0985);
      eg.add(new THREE.Mesh(g.eyeball, scleraMat));

      const limbal = new THREE.Mesh(g.limbal, limbalMat);
      limbal.position.z = 0.0160;
      eg.add(limbal);

      const iris = new THREE.Mesh(g.iris, irisMat);
      iris.position.z = 0.0162;
      eg.add(iris);

      const pupil = new THREE.Mesh(g.pupil, pupilMat);
      pupil.position.z = 0.0164;
      eg.add(pupil);

      const catchL = new THREE.Mesh(g.catchlight, catchMat);
      catchL.position.set(0.0032, 0.0034, 0.0166);
      eg.add(catchL);

      const lid = new THREE.Mesh(g.eyelid, this.skinMat);
      lid.rotation.x = 0.04;
      eg.add(lid);

      const lowerLid = new THREE.Mesh(g.lowerEyelid, this.skinMat);
      lowerLid.rotation.x = -0.04;
      eg.add(lowerLid);

      this.headBone.add(eg);
      return { group: eg, lid };
    };

    const eL = buildEye(-1);
    this.eyeL = eL.group;
    this.eyelidL = eL.lid;
    const eR = buildEye(1);
    this.eyeR = eR.group;
    this.eyelidR = eR.lid;

    // Calm naturally arched eyebrows hugging right over orbital brow ridge
    this.browL = new THREE.Mesh(g.brow, this.hairMat);
    this.browL.position.set(-0.036, 0.0355, 0.1145);
    this.browL.rotation.z = 0.03;
    this.headBone.add(this.browL);

    this.browR = new THREE.Mesh(g.brow, this.hairMat);
    this.browR.position.set(0.036, 0.0355, 0.1145);
    this.browR.scale.x = -1;
    this.browR.rotation.z = -0.03;
    this.headBone.add(this.browR);

    // Sculpted Calm Natural Human Mouth (matching Ref Images 1, 2 & 3 — NO protruding teeth block!)
    const lipUpperCol = new THREE.Color(opts.profile.skinTone || '#d8a581').lerp(new THREE.Color('#8e4047'), 0.42);
    const lipLowerCol = new THREE.Color(opts.profile.skinTone || '#d8a581').lerp(new THREE.Color('#a45056'), 0.48);
    const upperLipMat = new THREE.MeshStandardMaterial({ color: lipUpperCol, roughness: 0.44, metalness: 0.02 });
    const lowerLipMat = new THREE.MeshStandardMaterial({ color: lipLowerCol, roughness: 0.32, metalness: 0.04 });

    const upperLip = new THREE.Mesh(g.upperLip, upperLipMat);
    upperLip.position.set(0, -0.0415, 0.1235);
    this.headBone.add(upperLip);

    // Articulated jaw bone cleanly tucked inside lower head
    this.jaw = new THREE.Bone();
    this.jaw.position.set(0, -0.0485, 0.056);
    this.headBone.add(this.jaw);

    const lowerLip = new THREE.Mesh(g.lowerLip, lowerLipMat);
    lowerLip.position.set(0, 0.0002, 0.0665);
    this.jaw.add(lowerLip);

    // Subtle warm ivory upper teeth tucked deeply inside (visible realistically only when mouth opens!)
    const teethMat = new THREE.MeshStandardMaterial({ color: 0xdad5cc, roughness: 0.38, metalness: 0.02 });
    const teeth = new THREE.Mesh(g.teethArc, teethMat);
    teeth.position.set(0, -0.0432, 0.1145);
    teeth.scale.set(0.78, 0.65, 0.8);
    this.headBone.add(teeth);

    const mouthCavity = new THREE.Mesh(g.mouthCavity, new THREE.MeshBasicMaterial({ color: 0x240b0e }));
    mouthCavity.position.set(0, 0.0058, 0.0600);
    this.jaw.add(mouthCavity);

    // Cohesive Arms + Seamless Deltoid Caps + Wrist Tape + 5-Finger Articulated Hands
    const hasWristTapeL = !this.isReferee && this.rigSeed % 3 === 0;
    const hasWristTapeR = !this.isReferee && this.rigSeed % 2 === 0;

    const leftArm = this.buildArm(-1, g, gloveMat, opts.castShadow, hasWristTapeL);
    this.shoulderL = leftArm.shoulder;
    this.elbowL = leftArm.elbow;
    this.handL = leftArm.hand;

    const rightArm = this.buildArm(1, g, gloveMat, opts.castShadow, hasWristTapeR);
    this.shoulderR = rightArm.shoulder;
    this.elbowR = rightArm.elbow;
    this.handR = rightArm.hand;

    // Legs (Organic Lathe Thigh/Calf + IK-driven + Sculpted Cleats)
    const leftLeg = this.buildLeg(-1, g, bootMat, soleMat, opts.castShadow);
    this.hipL = leftLeg.hip;
    this.kneeL = leftLeg.knee;
    this.ankleL = leftLeg.ankle;
    this.toeL = leftLeg.toe;

    const rightLeg = this.buildLeg(1, g, bootMat, soleMat, opts.castShadow);
    this.hipR = rightLeg.hip;
    this.kneeR = rightLeg.knee;
    this.ankleR = rightLeg.ankle;
    this.toeR = rightLeg.toe;
  }

  private buildHairstyle(g: SharedGeometries, style: number): void {
    while (this.hairGroup.children.length > 0) {
      this.hairGroup.remove(this.hairGroup.children[0]);
    }
    // Tilted smoothly back so forehead/brows stay completely clear and nape hugs skull (ZERO vertical cliffs!)
    const baseCap = new THREE.Mesh(g.hairFade, this.hairMat);
    baseCap.position.set(0, 0.012, -0.008);
    baseCap.rotation.x = -0.22;
    this.hairGroup.add(baseCap);

    if (style === 0) {
      // Burst Fade / Textured Mullet Fade (Ref Image 1!)
      const top = new THREE.Mesh(g.hairTightTop, this.hairMat);
      top.position.set(0, 0.036, 0.004);
      top.scale.set(0.95, 0.96, 1.06);
      top.rotation.x = -0.08;
      this.hairGroup.add(top);
      const nape = new THREE.Mesh(g.hairTightTop, this.hairMat);
      nape.position.set(0, 0.010, -0.042);
      nape.scale.set(0.76, 0.86, 0.72);
      nape.rotation.x = -0.78;
      this.hairGroup.add(nape);
    } else if (style === 1) {
      // Soft Layered Wavy Volume (Ref Image 2 — Isco!)
      const top = new THREE.Mesh(g.hairTightTop, this.hairMat);
      top.position.set(0, 0.042, 0.001);
      top.scale.set(0.99, 1.0, 1.08);
      top.rotation.x = -0.10;
      this.hairGroup.add(top);
      for (const sx of [-1, 1] as const) {
        for (let j = 0; j < 2; j++) {
          const wave = new THREE.Mesh(g.hairLock, this.hairMat);
          wave.position.set(sx * (0.012 + j * 0.016), 0.022 - j * 0.004, -0.016 - j * 0.008);
          wave.scale.set(sx * 1.06, 1.02, 0.98);
          wave.rotation.y = sx * (-0.34 - j * 0.24);
          this.hairGroup.add(wave);
        }
      }
    } else if (style === 2) {
      // Sleek Cornrow Braids hugging scalp contour backward
      const xs = [-0.062, -0.038, -0.013, 0.013, 0.038, 0.062];
      for (let i = 0; i < xs.length; i++) {
        const braid = new THREE.Mesh(g.hairBraid, this.hairMat);
        braid.position.x = xs[i];
        braid.scale.set(0.90, 0.96 - Math.abs(xs[i]) * 0.95, 0.94);
        this.hairGroup.add(braid);
      }
    } else if (style === 3) {
      // Center-Parted Flow + Flush White Athletic Headband (Ref Image 3 — Vitinha!)
      const headband = new THREE.Mesh(
        g.headband,
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85 }),
      );
      headband.rotation.x = Math.PI * 0.44;
      headband.position.set(0, 0.068, -0.006);
      headband.scale.set(0.94, 1.03, 0.98);
      this.hairGroup.add(headband);

      for (const sx of [-1, 1] as const) {
        for (let j = 0; j < 3; j++) {
          const lock = new THREE.Mesh(g.hairLock, this.hairMat);
          lock.scale.set(sx * (1.02 + j * 0.05), 1.04, 0.98);
          lock.position.set(sx * (0.012 + j * 0.014), 0.016 - j * 0.004, -0.010 - j * 0.012);
          lock.rotation.y = sx * (-0.22 - j * 0.24);
          this.hairGroup.add(lock);
        }
      }
    } else {
      // Soft Swept Textured Crown
      const top = new THREE.Mesh(g.hairTightTop, this.hairMat);
      top.position.set(0, 0.038, 0.006);
      top.scale.set(0.96, 0.95, 1.07);
      top.rotation.x = -0.09;
      this.hairGroup.add(top);
      for (const sx of [-1, 1] as const) {
        for (let j = 0; j < 2; j++) {
          const lock = new THREE.Mesh(g.hairLock, this.hairMat);
          lock.position.set(sx * (0.008 + j * 0.018), 0.018, -0.012);
          lock.scale.set(sx * 1.0, 0.96, 0.98);
          lock.rotation.y = sx * (-0.20 - j * 0.18);
          this.hairGroup.add(lock);
        }
      }
    }
  }

  private buildArm(
    sideSign: -1 | 1,
    g: SharedGeometries,
    handMat: THREE.Material,
    castShadow: boolean,
    withTape: boolean,
  ): { shoulder: THREE.Bone; elbow: THREE.Bone; hand: HandRig } {
    const shoulder = new THREE.Bone();
    // Tucked smoothly inside the sloped single-mesh jersey shoulder edge
    shoulder.position.set(sideSign * 0.198, 0.398, -0.008);
    this.spine.add(shoulder);

    const cap = new THREE.Mesh(g.shoulderCap, this.sleeveMat);
    cap.scale.set(1.02, 0.90, 0.92);
    cap.position.set(-sideSign * 0.016, 0.010, 0);
    cap.castShadow = castShadow;
    shoulder.add(cap);

    const upperMesh = new THREE.Mesh(g.upperArm, this.sleeveMat);
    upperMesh.castShadow = castShadow;
    shoulder.add(upperMesh);

    const elbow = new THREE.Bone();
    elbow.position.set(0, -0.275, 0);
    shoulder.add(elbow);

    const foreMesh = new THREE.Mesh(g.foreArm, this.skinMat);
    foreMesh.castShadow = castShadow;
    elbow.add(foreMesh);

    if (withTape) {
      const tape = new THREE.Mesh(
        g.wristTape,
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.8 }),
      );
      tape.position.y = -0.22;
      elbow.add(tape);
    }

    const wrist = new THREE.Bone();
    wrist.position.set(0, -0.255, 0);
    elbow.add(wrist);

    const palm = new THREE.Mesh(g.palm, handMat);
    palm.position.y = -0.036;
    wrist.add(palm);

    const fingers: FingerRig[] = [];
    const offsetsX = [-0.032 * sideSign, -0.022, -0.007, 0.008, 0.022];
    const splays = [-0.46 * sideSign, -0.20, -0.04, 0.12, 0.28];
    const scales = [0.78, 1.0, 1.08, 0.98, 0.80];

    for (let i = 0; i < 5; i++) {
      const prox = new THREE.Bone();
      if (i === 0) {
        prox.position.set(offsetsX[i], -0.032, 0.015);
      } else {
        prox.position.set(offsetsX[i], -0.072, 0.002);
      }
      prox.scale.setScalar(scales[i]);
      wrist.add(prox);
      prox.add(new THREE.Mesh(g.phalanxP, handMat));

      const dist = new THREE.Bone();
      dist.position.set(0, -0.030, 0);
      prox.add(dist);
      dist.add(new THREE.Mesh(g.phalanxD, handMat));

      fingers.push({ proximal: prox, distal: dist, splay: splays[i] });
    }

    return { shoulder, elbow, hand: { wrist, fingers } };
  }

  private buildLeg(
    sideSign: -1 | 1,
    g: SharedGeometries,
    bootMat: THREE.Material,
    soleMat: THREE.Material,
    castShadow: boolean,
  ): { hip: THREE.Bone; knee: THREE.Bone; ankle: THREE.Bone; toe: THREE.Bone } {
    const hip = new THREE.Bone();
    hip.position.set(sideSign * 0.102, -0.04, 0);
    this.pelvis.add(hip);

    const thighMesh = new THREE.Mesh(g.thigh, this.shortsMat);
    thighMesh.castShadow = castShadow;
    hip.add(thighMesh);

    const knee = new THREE.Bone();
    knee.position.set(0, -FEMUR_LEN, 0);
    hip.add(knee);

    const shinMesh = new THREE.Mesh(g.shin, this.socksMat);
    shinMesh.castShadow = castShadow;
    knee.add(shinMesh);

    const bandMesh = new THREE.Mesh(g.sockBand, this.shortsMat);
    bandMesh.position.y = -0.055;
    knee.add(bandMesh);

    const ankle = new THREE.Bone();
    ankle.position.set(0, -TIBIA_LEN, 0);
    knee.add(ankle);

    const footMesh = new THREE.Mesh(g.footUpper, bootMat);
    footMesh.castShadow = castShadow;
    ankle.add(footMesh);

    const soleMesh = new THREE.Mesh(g.soleplate, soleMat);
    ankle.add(soleMesh);

    const toe = new THREE.Bone();
    toe.position.set(0, -0.028, 0.12);
    ankle.add(toe);
    toe.add(new THREE.Mesh(g.toe, bootMat));

    return { hip, knee, ankle, toe };
  }

  setKit(profile: PlayerProfile, primary: string, secondary: string, gkColor: string): void {
    Object.assign(this.profile, profile);
    this.rigSeed = hashString(profile.id + profile.shortName);
    const isGk = !this.isReferee && profile.position === 'POR';
    const p = this.isReferee ? '#0c1118' : isGk ? gkColor : primary;
    const s = this.isReferee ? '#d9f94e' : isGk ? '#111827' : secondary;

    this.jerseyMat.map = getJerseyTexture(p, s, this.isReferee ? 0 : profile.number, profile.shortName, this.isReferee);
    this.jerseyMat.needsUpdate = true;
    this.sleeveMat.color.set(p);
    this.shortsMat.map = getShortsTexture(this.isReferee ? '#0a0e14' : s, this.isReferee ? '#d9f94e' : p);
    this.shortsMat.needsUpdate = true;
    this.socksMat.color.set(this.isReferee ? '#0f141c' : p);
    this.skinMat.color.set(profile.skinTone);
    this.faceMat.map = getFaceTexture(profile.skinTone, profile.hairColor, this.rigSeed);
    this.faceMat.needsUpdate = true;
    this.hairMat.color.set(profile.hairColor);
    const chosenHair = this.hairStyleOverride ?? (this.rigSeed % 5);
    this.buildHairstyle(getSharedGeometries(), chosenHair);
  }

  setActiveIndicator(active: boolean, isUserTeam: boolean): void {
    this.isActive = active;
    this.selectRing.visible = active;
    this.chevron.visible = active && isUserTeam;
  }

  update(inp: RigUpdateInput): void {
    const { dt, elapsed, speed, maxSpeed, turnRate, decelerating, stamina, state, stateTime } = inp;
    const speedRatio = clamp(speed / Math.max(1, maxSpeed), 0, 1.25);

    if (speed > 0.12 && state !== 'tackle' && state !== 'gk_dive') {
      const strideLen = state === 'sprint' ? 2.55 : state === 'jockey' ? 1.4 : 2.05;
      this.stridePhase += (speed / strideLen) * Math.PI * 2 * dt;
    }

    const isSprint = state === 'sprint';
    const isJockey = state === 'jockey';
    const isTackle = state === 'tackle';
    const isKick = state === 'kick';
    const isJuggle = state === 'juggle';
    const isRefPickup = state === 'ref_pickup';
    const isRefPlace = state === 'ref_place';
    const isRefSignal = state === 'ref_signal';
    const isCornerReady = state === 'corner_ready';
    const isMiss = state === 'miss_reaction';
    const isCelebArms = state === 'celebrate_arms';
    const isCelebBino = state === 'celebrate_binoculars';
    const isCelebMask = state === 'celebrate_mask';
    const isCelebrate = state === 'celebrate' || isCelebArms || isCelebBino || isCelebMask;
    const isDive = state === 'gk_dive';

    let refCrouch = 0;
    let refHold = 0;
    if (isRefPickup) {
      if (stateTime < 0.72) {
        refCrouch = Math.sin((stateTime / 0.72) * Math.PI);
        refHold = clamp((stateTime - 0.3) / 0.42, 0, 1);
      } else {
        refCrouch = 0;
        refHold = 1;
      }
    } else if (isRefPlace) {
      if (stateTime < 0.65) {
        refCrouch = Math.sin((stateTime / 0.65) * Math.PI);
        refHold = clamp(1 - stateTime / 0.36, 0, 1);
      } else {
        refCrouch = 0;
        refHold = 0;
      }
    }

    const missHandsUp = isMiss ? clamp(1 - Math.max(0, stateTime - 1.05) / 0.55, 0, 1) : 0;

    const targetLean =
      isRefPickup || isRefPlace
        ? refCrouch * 0.62
        : isMiss
          ? 0.14 + (1 - missHandsUp) * 0.16
          : isCornerReady
            ? 0.08
            : isJuggle
              ? -0.04
              : isSprint
                ? 0.28 + speedRatio * 0.12
                : isJockey
                  ? 0.22
                  : isCelebArms
                    ? -0.10
                    : isCelebrate
                      ? -0.05
                      : speedRatio * 0.14;
    const targetCrouch =
      isRefPickup || isRefPlace
        ? refCrouch * 0.36
        : isCornerReady
          ? 0.05
          : isMiss
            ? 0.06
            : isJuggle
              ? 0.04
              : isJockey
                ? 0.14
                : isSprint
                  ? 0.06
                  : speedRatio * 0.03;
    const targetBank = clamp(-turnRate * 0.14, -0.26, 0.26);

    this.blendLean = damp(this.blendLean, targetLean, 10, dt);
    this.blendCrouch = damp(this.blendCrouch, targetCrouch, 10, dt);
    this.blendBank = damp(this.blendBank, targetBank, 9, dt);
    this.blendTackle = damp(this.blendTackle, isTackle ? 1 : 0, 14, dt);
    this.blendDive = damp(this.blendDive, isDive ? 1 : 0, 16, dt);

    this.blendFist = damp(this.blendFist, isSprint || isKick ? 1 : speedRatio * 0.45, 11, dt);
    this.blendSpread = damp(
      this.blendSpread,
      decelerating || isJockey || isDive || isJuggle || isMiss || isCornerReady ? 1 : 0,
      12,
      dt,
    );
    this.blendPoint = damp(this.blendPoint, inp.pointingForPass && !isSprint ? 1 : 0, 12, dt);

    // Facial expressions: natural blinking, calm almond eyelids covering top ~28% of iris, relaxed mouth
    const blinkCycle = (elapsed + this.blinkSeed) % 4.1;
    const isBlinking = blinkCycle > 3.96;
    const lidAngle = isBlinking ? 0.28 : isMiss ? -0.14 : 0.04;
    this.eyelidL.rotation.x = damp(this.eyelidL.rotation.x, lidAngle, 28, dt);
    this.eyelidR.rotation.x = damp(this.eyelidR.rotation.x, lidAngle, 28, dt);

    const fatigue = 1 - clamp(stamina, 0, 1);
    const breathFreq = 2.0 + fatigue * 5.0 + speedRatio * 2.2;
    const breath = 0.5 + 0.5 * Math.sin(elapsed * breathFreq);
    const targetMouth = isCelebArms
      ? 0.48
      : state === 'celebrate'
        ? 0.82
        : isMiss
          ? 0.68
          : inp.impactGrimace > 0.2
            ? 0.46 * inp.impactGrimace
            : (0.02 + fatigue * 0.34) * breath;
    const targetBrow = isMiss
      ? -0.26
      : isCelebrate
        ? -0.12
        : inp.impactGrimace > 0.2
          ? 0.20
          : isSprint
            ? 0.08
            : 0.02;
    this.blendMouth = damp(this.blendMouth, targetMouth, 12, dt);
    this.blendBrow = damp(this.blendBrow, targetBrow, 10, dt);

    // Pelvis height — soaring airborne launch on high GK dives!
    const diveAirLift = isDive ? Math.sin(clamp(stateTime / 0.72, 0, 1) * Math.PI) * (0.28 + (inp.diveHeight ?? 0.5) * 0.62) : 0;
    const gaitBob = speed > 0.15 ? Math.abs(Math.sin(this.stridePhase)) * (0.03 + speedRatio * 0.05) : Math.sin(elapsed * 2.1) * 0.010;
    const celebrateHop = state === 'celebrate' ? Math.abs(Math.sin(elapsed * 8.5)) * 0.32 : 0;
    const juggleBob = isJuggle ? Math.abs(Math.sin(elapsed * 4.4)) * 0.028 : 0;
    let hipY = HIP_BASE_Y - this.blendCrouch + gaitBob + celebrateHop + juggleBob + diveAirLift;
    hipY = hipY * (1 - this.blendTackle * 0.72) * (1 - this.blendDive * (0.28 - (inp.diveHeight ?? 0.5) * 0.22));
    this.pelvis.position.y = hipY;

    const hipTwist = speed > 0.15 ? Math.sin(this.stridePhase) * 0.12 * speedRatio : isJuggle ? Math.sin(elapsed * 4.4) * 0.07 : 0;
    this.pelvis.rotation.set(
      this.blendTackle * -1.18,
      hipTwist,
      this.blendBank * 0.65 + this.blendDive * inp.diveDir * 1.38,
    );

    this.spine.rotation.set(
      this.blendLean + breath * (0.012 + fatigue * 0.022) + this.blendTackle * 0.42,
      -hipTwist * 1.25,
      this.blendBank * 0.5,
    );

    const hipWorldDown = Math.max(0.28, hipY - 0.04);
    const strideAmp = isJockey ? 0.22 : (0.18 + speedRatio * 0.46) * (isSprint ? 1.15 : 1.0);
    const liftAmp = isJockey ? 0.08 : 0.07 + speedRatio * 0.22;

    this.solveAndApplyLeg('left', this.stridePhase, strideAmp, liftAmp, hipWorldDown, inp);
    this.solveAndApplyLeg('right', this.stridePhase + Math.PI, strideAmp, liftAmp, hipWorldDown, inp);

    const armSwing = speed > 0.15 ? Math.sin(this.stridePhase) * (0.35 + speedRatio * 0.65) : 0;
    const elbowBend = 0.18 + speedRatio * 0.98;

    let poseLeftHand: 'normal' | 'bino' | 'mask' = 'normal';
    let poseRightHand: 'normal' | 'bino' | 'mask' = 'normal';

    if (isCelebArms) {
      this.shoulderL.rotation.set(-1.12, 0.42, 0.44);
      this.elbowL.rotation.set(-1.42, 0.62, 0);
      this.shoulderR.rotation.set(-1.18, -0.42, -0.44);
      this.elbowR.rotation.set(-1.48, -0.62, 0);
    } else if (isCelebBino) {
      this.shoulderL.rotation.set(-1.95, 0.15, -0.48);
      this.elbowL.rotation.set(-1.92, -0.35, 0.15);
      this.shoulderR.rotation.set(-1.95, -0.15, 0.48);
      this.elbowR.rotation.set(-1.92, 0.35, -0.15);
      poseLeftHand = 'bino';
      poseRightHand = 'bino';
    } else if (isCelebMask) {
      this.shoulderR.rotation.set(-1.72, -0.36, 0.22);
      this.elbowR.rotation.set(-1.68, -0.42, -0.18);
      this.shoulderL.rotation.set(-0.22, 0, -0.46);
      this.elbowL.rotation.set(-0.42, 0, 0);
      poseRightHand = 'mask';
    } else if (isMiss) {
      const up = missHandsUp;
      const sx = -2.35 * up + -0.35 * (1 - up);
      const sz = 0.58 * up + 0.36 * (1 - up);
      const ex = -1.72 * up + -0.82 * (1 - up);
      this.shoulderL.rotation.set(sx, 0.22 * up, -sz);
      this.elbowL.rotation.set(ex, 0.32 * up, 0);
      this.shoulderR.rotation.set(sx, -0.22 * up, sz);
      this.elbowR.rotation.set(ex, -0.32 * up, 0);
    } else if (isCornerReady) {
      this.shoulderL.rotation.set(-0.14, 0, -0.22);
      this.elbowL.rotation.set(-0.34, 0, 0);
      this.shoulderR.rotation.set(-0.10, 0, 0.24);
      this.elbowR.rotation.set(-0.32, 0, 0);
    } else if (isRefSignal) {
      this.shoulderR.rotation.set(-1.55, 0, 0.25);
      this.elbowR.rotation.set(-0.15, 0, 0);
      this.shoulderL.rotation.set(-1.52, -0.35, -0.22);
      this.elbowL.rotation.set(-1.45, 0.25, 0);
    } else if (isRefPickup || isRefPlace) {
      const reach = -0.82 - refCrouch * 0.65 - refHold * 0.18;
      this.shoulderL.rotation.set(reach, 0.12, 0.12);
      this.elbowL.rotation.set(-0.65 - refHold * 0.45, 0, 0);
      this.shoulderR.rotation.set(reach, -0.12, -0.12);
      this.elbowR.rotation.set(-0.65 - refHold * 0.45, 0, 0);
    } else if (isJuggle) {
      const bal = Math.sin(elapsed * 4.4) * 0.08;
      this.shoulderL.rotation.set(-0.10 + bal, 0, -0.22);
      this.elbowL.rotation.set(-0.42, 0, 0);
      this.shoulderR.rotation.set(-0.10 - bal, 0, 0.22);
      this.elbowR.rotation.set(-0.42, 0, 0);
    } else if (state === 'celebrate') {
      this.shoulderL.rotation.set(-2.35 + Math.sin(elapsed * 9) * 0.25, 0, -0.55);
      this.elbowL.rotation.set(-0.35, 0, 0);
      this.shoulderR.rotation.set(-2.35 - Math.sin(elapsed * 9) * 0.25, 0, 0.55);
      this.elbowR.rotation.set(-0.35, 0, 0);
    } else if (isDive) {
      this.shoulderL.rotation.set(-2.95, 0, -0.18);
      this.elbowL.rotation.set(-0.08, 0, 0);
      this.shoulderR.rotation.set(-2.95, 0, 0.18);
      this.elbowR.rotation.set(-0.08, 0, 0);
    } else {
      this.shoulderL.rotation.set(-armSwing, 0, -0.12 - this.blendSpread * 0.30 - this.blendBank * 0.36);
      this.elbowL.rotation.set(-elbowBend, 0, 0);

      const pointLift = this.blendPoint * -1.15;
      this.shoulderR.rotation.set(
        armSwing * (1 - this.blendPoint) + pointLift,
        0,
        0.12 + this.blendSpread * 0.30 - this.blendBank * 0.36,
      );
      this.elbowR.rotation.set(-elbowBend * (1 - this.blendPoint * 0.85), 0, 0);
    }

    this.applyHandGesture(this.handL, false, poseLeftHand);
    this.applyHandGesture(this.handR, (this.blendPoint > 0.4 || isRefSignal) && poseRightHand === 'normal', poseRightHand);

    _targetWorld.set(inp.lookTarget.x, inp.lookTarget.y, inp.lookTarget.z);
    _targetLocal.copy(_targetWorld);
    this.root.worldToLocal(_targetLocal);
    const lookYaw = isMiss
      ? Math.sin(stateTime * 7.2) * 0.42
      : isCelebrate
        ? 0
        : clamp(Math.atan2(_targetLocal.x, Math.max(0.2, _targetLocal.z)), -0.85, 0.85);
    const lookPitch = isMiss
      ? -0.22 + (1 - missHandsUp) * 0.36
      : isJuggle
        ? -0.02
        : isCelebArms
          ? -0.16
          : isCelebrate
            ? -0.04
            : clamp(-Math.atan2(_targetLocal.y - 1.62, Math.hypot(_targetLocal.x, _targetLocal.z) + 0.1), -0.45, 0.4);

    _euler.set(lookPitch * 0.45, lookYaw * 0.45, 0, 'YXZ');
    _headQuatTarget.setFromEuler(_euler);
    this.neck.quaternion.slerp(_headQuatTarget, 1 - Math.exp(-8 * dt));

    _euler.set(lookPitch * 0.55, lookYaw * 0.55, 0, 'YXZ');
    _headQuatTarget.setFromEuler(_euler);
    this.headBone.quaternion.slerp(_headQuatTarget, 1 - Math.exp(-10 * dt));

    const eyeYaw = clamp(lookYaw * 0.42, -0.35, 0.35);
    const eyePitch = clamp(lookPitch * 0.42, -0.25, 0.25);
    this.eyeL.rotation.set(eyePitch, eyeYaw, 0);
    this.eyeR.rotation.set(eyePitch, eyeYaw, 0);

    // Subtle smooth jaw opening revealing teeth only when mouth opens wide
    this.jaw.rotation.x = this.blendMouth * 0.24;
    this.browL.rotation.z = 0.03 - this.blendBrow;
    this.browR.rotation.z = -0.03 + this.blendBrow;

    if (this.isActive && this.chevron.visible) {
      this.chevron.position.y = 2.24 * this.heightScale + Math.sin(elapsed * 5.2) * 0.09;
      this.chevron.rotation.y = elapsed * 2.2;
    }
  }

  private solveAndApplyLeg(
    which: 'left' | 'right',
    phase: number,
    strideAmp: number,
    liftAmp: number,
    hipDown: number,
    inp: RigUpdateInput,
  ): void {
    const hip = which === 'left' ? this.hipL : this.hipR;
    const knee = which === 'left' ? this.kneeL : this.kneeR;
    const ankle = which === 'left' ? this.ankleL : this.ankleR;
    const toe = which === 'left' ? this.toeL : this.toeR;

    const moving = inp.speed > 0.14;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    let footF = moving ? s * strideAmp : 0.02;
    let footLift = moving ? Math.max(0, c) * liftAmp : 0;
    let toeFlex = moving && c < 0 && s < -0.2 ? 0.42 : 0;

    if (inp.state === 'corner_ready') {
      footF = which === 'left' ? -0.14 : 0.12;
      footLift = 0;
      toeFlex = 0;
    } else if (inp.state === 'juggle') {
      const cycle = (inp.elapsed * 4.4) % (Math.PI * 2);
      const isRightTurn = cycle < Math.PI;
      const localPhase = isRightTurn ? cycle : cycle - Math.PI;
      if ((which === 'right' && isRightTurn) || (which === 'left' && !isRightTurn)) {
        const tap = Math.sin(localPhase);
        footF = 0.24 * tap;
        footLift = 0.30 * tap;
        toeFlex = -0.32 * tap;
      } else {
        footF = -0.02;
        footLift = 0;
        toeFlex = 0;
      }
    }

    if (inp.state === 'kick' && inp.kickLeg === which) {
      const t = clamp(inp.stateTime / 0.36, 0, 1);
      if (t < 0.3) {
        const k = t / 0.3;
        footF = -0.48 * k;
        footLift = 0.28 * k;
        toeFlex = -0.35 * k;
      } else if (t < 0.55) {
        const k = (t - 0.3) / 0.25;
        footF = -0.48 + 1.05 * k;
        footLift = 0.28 - 0.12 * k + 0.18 * k;
        toeFlex = 0.48;
      } else {
        const k = (t - 0.55) / 0.45;
        footF = 0.57 * (1 - k);
        footLift = 0.34 * (1 - k);
        toeFlex = 0.48 * (1 - k);
      }
    }

    if (this.blendTackle > 0.05) {
      const isLead = which === 'right';
      const tf = isLead ? 0.72 : -0.18;
      const tl = isLead ? 0.12 : 0.35;
      footF = footF * (1 - this.blendTackle) + tf * this.blendTackle;
      footLift = footLift * (1 - this.blendTackle) + tl * this.blendTackle;
    }

    const localDown = Math.max(0.22, hipDown - footLift);
    solveTwoBoneLegIK(footF, localDown, FEMUR_LEN, TIBIA_LEN, _ikOut);

    hip.rotation.set(-_ikOut.hipAngle, 0, which === 'left' ? -0.03 : 0.03);
    knee.rotation.set(_ikOut.kneeAngle, 0, 0);

    const pitchComp = _ikOut.hipAngle - _ikOut.kneeAngle;
    const bankZ = this.blendBank * 0.55;
    ankle.rotation.set(pitchComp * (footLift < 0.03 ? 0.95 : 0.45), 0, bankZ);
    toe.rotation.x = -toeFlex;
  }

  private applyHandGesture(hand: HandRig, pointing: boolean, pose: 'normal' | 'bino' | 'mask' = 'normal'): void {
    for (let i = 0; i < hand.fingers.length; i++) {
      const f = hand.fingers[i];
      const isIndex = i === 1;
      const isThumb = i === 0;
      let curl = 0.18 + this.blendFist * 1.05 - this.blendSpread * 0.18;
      let splayBoost = 0.35 + this.blendSpread * 0.9;
      if (pose === 'bino') {
        curl = isThumb || isIndex ? 0.92 : 0.32;
        splayBoost = 0.65;
      } else if (pose === 'mask') {
        curl = isThumb || isIndex ? 0.12 : 0.72;
        splayBoost = isThumb || isIndex ? 1.8 : 0.4;
      } else if (pointing) {
        curl = isIndex ? 0.04 : isThumb ? 0.75 : 1.25;
      }
      curl = clamp(curl, 0, 1.38);
      f.proximal.rotation.x = -curl * 0.85;
      f.proximal.rotation.z = f.splay * splayBoost;
      f.distal.rotation.x = -curl * 0.95;
    }
  }
}
