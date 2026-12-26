import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PITCH, type EngineSettings, type LightingPreset, type TeamSide } from './types';
import type { Vec3Like } from './physics_core';

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

/** Detects software WebGL (SwiftShader/llvmpipe/WARP) strictly for rendering cost pacing */
export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

let cachedNetTexture: THREE.CanvasTexture | null = null;
function getGoalNetTexture(): THREE.CanvasTexture {
  if (cachedNetTexture) return cachedNetTexture;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Subtle translucent diamond-mesh football twine (catches sunlight & floodlights beautifully)
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  // Diagonal diamond lattice
  ctx.moveTo(0, 0);
  ctx.lineTo(size, size);
  ctx.moveTo(size, 0);
  ctx.lineTo(0, size);
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size, size / 2);
  ctx.lineTo(size / 2, size);
  ctx.lineTo(0, size / 2);
  ctx.closePath();
  ctx.stroke();

  // Knot highlights at intersections
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  const knots = [
    [0, 0], [size / 2, 0], [size, 0],
    [0, size / 2], [size / 2, size / 2], [size, size / 2],
    [0, size], [size / 2, size], [size, size],
  ];
  for (const [kx, ky] of knots) {
    ctx.beginPath();
    ctx.arc(kx, ky, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cachedNetTexture = tex;
  return tex;
}

/**
 * Mass-Spring deformable woven goal net (back panel, roof panel, left & right side panels).
 * Renders BOTH a translucent diamond-twine cloth Mesh (DoubleSide, light-catching) AND subtle
 * structural cord highlights; deforms organically with coupled spring waves on ball impact and
 * gently ripples in the stadium breeze at all times.
 */
class MassSpringGoalNet {
  readonly group = new THREE.Group();
  private panels: Array<{
    cols: number;
    rows: number;
    rest: Float32Array;
    cur: Float32Array;
    vel: Float32Array;
    pinned: Uint8Array;
    geom: THREE.BufferGeometry;
    lineGeom: THREE.BufferGeometry;
    activeTimer: number;
  }> = [];

  constructor(private sideSign: -1 | 1, netLineMat: THREE.LineBasicMaterial) {
    const gx = sideSign * PITCH.HALF_L;
    const bx = gx + sideSign * PITCH.GOAL_DEPTH;
    const hw = PITCH.GOAL_HALF_W;
    const gh = PITCH.GOAL_HEIGHT;
    const netTex = getGoalNetTexture();

    const makeClothMat = (repU: number, repV: number) => {
      const t = netTex.clone();
      t.needsUpdate = true;
      t.repeat.set(repU, repV);
      return new THREE.MeshStandardMaterial({
        map: t,
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        alphaTest: 0.08,
        side: THREE.DoubleSide,
        roughness: 0.55,
        metalness: 0.08,
        depthWrite: false,
      });
    };

    // Back panel (slightly draped outward curve for authentic tensioned European goal net look)
    this.addPanel(16, 8, makeClothMat(18, 6), netLineMat, (u, v) => {
      const z = -hw + u * hw * 2;
      const y = v * gh;
      const drape = Math.sin(v * Math.PI) * 0.14;
      const x = bx - sideSign * (1 - v) * 0.14 + sideSign * drape;
      const pin = v === 0 || v === 1 || u === 0 || u === 1 ? 1 : 0;
      return [x, y, z, pin];
    });

    // Roof panel
    this.addPanel(16, 6, makeClothMat(18, 6), netLineMat, (u, v) => {
      const z = -hw + u * hw * 2;
      const x = gx + (bx - gx) * v;
      const sag = Math.sin(v * Math.PI) * 0.06;
      const y = gh - sag;
      const pin = v === 0 || v === 1 || u === 0 || u === 1 ? 1 : 0;
      return [x, y, z, pin];
    });

    // Left & right side panels
    for (const zSign of [-1, 1] as const) {
      const z = zSign * hw;
      this.addPanel(7, 8, makeClothMat(6, 6), netLineMat, (u, v) => {
        const x = gx + (bx - gx) * u;
        const y = v * gh;
        const pin = u === 0 || u === 1 || v === 0 || v === 1 ? 1 : 0;
        return [x, y, z, pin];
      });
    }
  }

  private addPanel(
    cols: number,
    rows: number,
    clothMat: THREE.MeshStandardMaterial,
    lineMat: THREE.LineBasicMaterial,
    fn: (u: number, v: number) => [number, number, number, number],
  ): void {
    const count = cols * rows;
    const rest = new Float32Array(count * 3);
    const cur = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const pinned = new Uint8Array(count);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const v = r / (rows - 1);
        const idx = r * cols + c;
        const [x, y, z, pin] = fn(u, v);
        rest[idx * 3] = x;
        rest[idx * 3 + 1] = y;
        rest[idx * 3 + 2] = z;
        cur[idx * 3] = x;
        cur[idx * 3 + 1] = y;
        cur[idx * 3 + 2] = z;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
        pinned[idx] = pin;
      }
    }

    const triIndices: number[] = [];
    const lineIndices: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (c < cols - 1) lineIndices.push(i, i + 1);
        if (r < rows - 1) lineIndices.push(i, i + cols);
        if (c < cols - 1 && r < rows - 1) {
          const a = i;
          const b = i + 1;
          const d = i + cols;
          const e = i + cols + 1;
          triIndices.push(a, b, d, b, e, d);
        }
      }
    }

    const posAttr = new THREE.BufferAttribute(cur, 3);

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', posAttr);
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.setIndex(triIndices);
    geom.computeVertexNormals();
    const clothMesh = new THREE.Mesh(geom, clothMat);
    clothMesh.frustumCulled = false;
    this.group.add(clothMesh);

    const lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute('position', posAttr);
    lineGeom.setIndex(lineIndices);
    const lineMesh = new THREE.LineSegments(lineGeom, lineMat);
    lineMesh.frustumCulled = false;
    this.group.add(lineMesh);

    this.panels.push({ cols, rows, rest, cur, vel, pinned, geom, lineGeom, activeTimer: 0 });
  }

  /** Tests and resolves ball collision against the net cavity, injecting spring impulse */
  collideBall(pos: Vec3Like, vel: Vec3Like, radius: number): number {
    const s = this.sideSign;
    const gx = s * PITCH.HALF_L;
    const depth = PITCH.GOAL_DEPTH;
    const localDepth = (pos.x - gx) * s;
    if (localDepth < -radius || localDepth > depth + 1.0) return 0;

    let impactSpeed = 0;
    const hw = PITCH.GOAL_HALF_W;
    const gh = PITCH.GOAL_HEIGHT;

    if (localDepth > 0 && Math.abs(pos.z) <= hw + radius && pos.y <= gh + radius) {
      if (localDepth > depth - radius) {
        pos.x = gx + s * (depth - radius);
        if (vel.x * s > 0) {
          impactSpeed = Math.max(impactSpeed, Math.abs(vel.x));
          this.applyImpulse(pos, vel.x * 0.72, vel.y * 0.30, vel.z * 0.30);
          vel.x *= -0.16;
          vel.z *= 0.42;
          vel.y *= 0.42;
        }
      }
      if (Math.abs(pos.z) > hw - radius && localDepth > 0.15) {
        const zs = pos.z >= 0 ? 1 : -1;
        pos.z = zs * (hw - radius);
        if (vel.z * zs > 0) {
          impactSpeed = Math.max(impactSpeed, Math.abs(vel.z));
          this.applyImpulse(pos, vel.x * 0.25, vel.y * 0.22, vel.z * 0.72);
          vel.z *= -0.18;
          vel.x *= 0.52;
        }
      }
      if (pos.y > gh - radius && localDepth > 0.15) {
        pos.y = gh - radius;
        if (vel.y > 0) {
          impactSpeed = Math.max(impactSpeed, Math.abs(vel.y));
          this.applyImpulse(pos, vel.x * 0.25, vel.y * 0.65, vel.z * 0.25);
          vel.y *= -0.20;
        }
      }
    }
    return impactSpeed;
  }

  private applyImpulse(pos: Vec3Like, ix: number, iy: number, iz: number): void {
    const influenceR = 2.4;
    const invR2 = 1 / (influenceR * influenceR);
    for (const panel of this.panels) {
      let touched = false;
      const count = panel.pinned.length;
      for (let i = 0; i < count; i++) {
        if (panel.pinned[i]) continue;
        const dx = panel.cur[i * 3] - pos.x;
        const dy = panel.cur[i * 3 + 1] - pos.y;
        const dz = panel.cur[i * 3 + 2] - pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < influenceR * influenceR) {
          const w = 1 - d2 * invR2;
          panel.vel[i * 3] += ix * w;
          panel.vel[i * 3 + 1] += iy * w;
          panel.vel[i * 3 + 2] += iz * w;
          touched = true;
        }
      }
      if (touched) panel.activeTimer = 3.2;
    }
  }

  update(dt: number, elapsed = 0): void {
    const stiffness = 78;
    const neighborK = 48;
    const damping = Math.exp(-4.2 * dt);

    for (const panel of this.panels) {
      const { cols, rows, rest, cur, vel, pinned } = panel;
      const hasImpact = panel.activeTimer > 0;
      if (hasImpact) panel.activeTimer -= dt;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (pinned[i]) continue;
          const i3 = i * 3;
          if (hasImpact) {
            let fx = (rest[i3] - cur[i3]) * stiffness;
            let fy = (rest[i3 + 1] - cur[i3 + 1]) * stiffness;
            let fz = (rest[i3 + 2] - cur[i3 + 2]) * stiffness;

            if (c > 0) {
              const n = (i - 1) * 3;
              fx += (cur[n] - cur[i3] - (rest[n] - rest[i3])) * neighborK;
              fy += (cur[n + 1] - cur[i3 + 1] - (rest[n + 1] - rest[i3 + 1])) * neighborK;
              fz += (cur[n + 2] - cur[i3 + 2] - (rest[n + 2] - rest[i3 + 2])) * neighborK;
            }
            if (c < cols - 1) {
              const n = (i + 1) * 3;
              fx += (cur[n] - cur[i3] - (rest[n] - rest[i3])) * neighborK;
              fy += (cur[n + 1] - cur[i3 + 1] - (rest[n + 1] - rest[i3 + 1])) * neighborK;
              fz += (cur[n + 2] - cur[i3 + 2] - (rest[n + 2] - rest[i3 + 2])) * neighborK;
            }
            if (r > 0) {
              const n = (i - cols) * 3;
              fx += (cur[n] - cur[i3] - (rest[n] - rest[i3])) * neighborK;
              fy += (cur[n + 1] - cur[i3 + 1] - (rest[n + 1] - rest[i3 + 1])) * neighborK;
              fz += (cur[n + 2] - cur[i3 + 2] - (rest[n + 2] - rest[i3 + 2])) * neighborK;
            }
            if (r < rows - 1) {
              const n = (i + cols) * 3;
              fx += (cur[n] - cur[i3] - (rest[n] - rest[i3])) * neighborK;
              fy += (cur[n + 1] - cur[i3 + 1] - (rest[n + 1] - rest[i3 + 1])) * neighborK;
              fz += (cur[n + 2] - cur[i3 + 2] - (rest[n + 2] - rest[i3 + 2])) * neighborK;
            }

            vel[i3] = (vel[i3] + fx * dt) * damping;
            vel[i3 + 1] = (vel[i3 + 1] + fy * dt) * damping;
            vel[i3 + 2] = (vel[i3 + 2] + fz * dt) * damping;
          } else {
            // Subtle continuous stadium breeze ripple so the nets always look alive
            const breeze =
              Math.sin(elapsed * 2.1 + rest[i3 + 2] * 0.9 + rest[i3 + 1] * 0.7) * 0.035 +
              Math.sin(elapsed * 3.7 + rest[i3] * 1.1) * 0.014;
            cur[i3] = rest[i3] + this.sideSign * breeze;
            cur[i3 + 1] = rest[i3 + 1] + breeze * 0.25;
            cur[i3 + 2] = rest[i3 + 2] + breeze * 0.35;
          }
        }
      }

      if (hasImpact) {
        for (let i = 0; i < pinned.length; i++) {
          if (pinned[i]) continue;
          const i3 = i * 3;
          cur[i3] += vel[i3] * dt;
          cur[i3 + 1] += vel[i3 + 1] * dt;
          cur[i3 + 2] += vel[i3 + 2] * dt;
        }
      }

      (panel.geom.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      if (hasImpact) {
        panel.geom.computeVertexNormals();
      }
    }
  }
}

/** Zero-GC Object Pool ring buffer for turf spray, kick dust, and goal confetti */
export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private cursor = 0;
  private life: Float32Array;
  private maxLife: Float32Array;
  private px: Float32Array;
  private py: Float32Array;
  private pz: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private size: Float32Array;

  constructor(capacity = 260) {
    this.capacity = capacity;
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.size = new Float32Array(capacity);

    const geom = new THREE.BoxGeometry(0.14, 0.08, 0.14);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geom, mat, capacity);
    this.mesh.frustumCulled = false;
    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -10, 0), _quat.identity(), _scale);
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, _mat4);
      this.mesh.setColorAt(i, _color.setHex(0x84cc16));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    hexColor: number,
    spreadY = 1.0,
    baseSize = 1.0,
  ): void {
    _color.setHex(hexColor);
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      this.px[i] = x;
      this.py[i] = y;
      this.pz[i] = z;
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.75);
      this.vx[i] = Math.cos(a) * sp;
      this.vy[i] = (1.5 + Math.random() * speed * 0.6) * spreadY;
      this.vz[i] = Math.sin(a) * sp;
      this.maxLife[i] = 0.45 + Math.random() * 0.55;
      this.life[i] = this.maxLife[i];
      this.size[i] = baseSize * (0.7 + Math.random() * 0.7);
      this.mesh.setColorAt(i, _color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    let anyDirty = false;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      anyDirty = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        _scale.set(0, 0, 0);
        _mat4.compose(_pos.set(0, -10, 0), _quat.identity(), _scale);
        this.mesh.setMatrixAt(i, _mat4);
        continue;
      }
      this.vy[i] -= 11.5 * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] = Math.max(0.03, this.py[i] + this.vy[i] * dt);
      this.pz[i] += this.vz[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      const s = this.size[i] * t;
      _pos.set(this.px[i], this.py[i], this.pz[i]);
      _quat.setFromAxisAngle(_up, (1 - t) * 7 + i);
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
    }
    if (anyDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export const MAX_CROWD_COUNT = 15000;

/**
 * Monumental 3D Stadium Engine (Module 1):
 * - ACESFilmic WebGLRenderer, PCFSoftShadowMap (2048x2048 on GPU), software-WebGL guard
 * - Custom GLSL grass ShaderMaterial (stripes, blades, moisture, wear, floodlight specular, crisp lines)
 * - 4 curved 3-tier stands, metallic roof + trusses, 4 floodlight towers + volumetric beams
 * - Dynamic Canvas 2D LED perimeter boards
 * - 2 Mass-Spring deformable goal nets
 * - 15,000 InstancedMesh spectators with onBeforeCompile GPU vertex animation
 * - 40 giant waving flags with sinusoidal vertex shader
 */
export class StadiumEngine {
  readonly isSoftwareGl: boolean;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly keyLight: THREE.DirectionalLight;
  readonly particles: ParticlePool;
  readonly homeNet: MassSpringGoalNet;
  readonly awayNet: MassSpringGoalNet;

  private grassMaterial!: THREE.ShaderMaterial;
  private flagMaterial!: THREE.ShaderMaterial;
  private crowdMesh!: THREE.InstancedMesh;
  private crowdUniforms = { uTime: { value: 0 }, uExcitement: { value: 0.25 } };
  private hemiLight!: THREE.HemisphereLight;
  private fillLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private skyUniforms = {
    uHorizon: { value: new THREE.Color(0x0c1930) },
    uZenith: { value: new THREE.Color(0x02060e) },
    uGlow: { value: new THREE.Color(0x1f8e7d) },
  };
  private beamUniforms = {
    uOpacity: { value: 0.145 },
    uColor: { value: new THREE.Color(0xfff6e5) },
  };
  private jumbotronCanvas!: HTMLCanvasElement;
  private jumbotronCtx!: CanvasRenderingContext2D;
  private jumbotronTexture!: THREE.CanvasTexture;
  private lastJumbotronKey = '';
  private ledCanvas: HTMLCanvasElement;
  private ledCtx: CanvasRenderingContext2D;
  private ledTexture: THREE.CanvasTexture;
  private ledScroll = 0;
  private ledAccum = 0;
  private ledHomeName = 'ATLÉTICO DEL SOL';
  private ledAwayName = 'REAL IBERIA CF';
  private ledHomeColor = '#e11d48';
  private ledAwayColor = '#1d4ed8';
  private resizeObserver: ResizeObserver;
  private envRT: THREE.WebGLRenderTarget;

  constructor(private container: HTMLElement, settings: EngineSettings) {
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(240, container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.setAttribute('data-testid', 'match-canvas');
    container.appendChild(this.renderer.domElement);

    // WebGL context-loss resilience
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c162b);
    this.scene.fog = new THREE.FogExp2(0x0c162b, 0.0022);

    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.4, 520);
    this.camera.position.set(42, 13.5, 20);
    this.camera.lookAt(6, 13.5, -14);

    // Studio/Stadium environment reflection via PMREMGenerator + RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Balanced warm/cool PS5 stadium lighting rig (1 shadow caster + fill + dramatic rim backlight)
    this.hemiLight = new THREE.HemisphereLight(0x8fb8ff, 0x1b3a1f, 0.92);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.45);
    this.keyLight.position.set(42, 74, 48);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 15;
    this.keyLight.shadow.camera.far = 210;
    this.keyLight.shadow.camera.left = -66;
    this.keyLight.shadow.camera.right = 66;
    this.keyLight.shadow.camera.top = 52;
    this.keyLight.shadow.camera.bottom = -52;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x9bd0ff, 0.9);
    this.fillLight.position.set(-48, 52, -40);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0x7ef3d4, 0.9);
    this.rimLight.position.set(0, 22, -62);
    this.scene.add(this.rimLight);

    // LED perimeter dynamic Canvas 2D texture
    this.ledCanvas = document.createElement('canvas');
    this.ledCanvas.width = 1024;
    this.ledCanvas.height = 64;
    this.ledCtx = this.ledCanvas.getContext('2d')!;
    this.ledTexture = new THREE.CanvasTexture(this.ledCanvas);
    this.ledTexture.colorSpace = THREE.SRGBColorSpace;
    this.ledTexture.wrapS = THREE.RepeatWrapping;
    this.ledTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.ledTexture.repeat.set(4, 1);
    this.ledTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.redrawLedBoard();

    // Build all stadium layers
    this.buildSkyDome();
    this.buildPitch(settings.moisture);
    this.buildApronAndLedBoards();
    this.buildGoals();
    const netMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.28 });
    this.homeNet = new MassSpringGoalNet(-1, netMat);
    this.awayNet = new MassSpringGoalNet(1, netMat);
    this.scene.add(this.homeNet.group);
    this.scene.add(this.awayNet.group);

    this.buildMonumentalBowl();
    this.buildJumbotron();
    this.buildFloodlightTowers();
    this.buildInstancedCrowd();
    this.buildWavingFlags();

    this.particles = new ParticlePool(260);
    this.scene.add(this.particles.mesh);

    this.applySettings(settings);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private buildSkyDome(): void {
    const geom = new THREE.SphereGeometry(420, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uHorizon;
        uniform vec3 uZenith;
        uniform vec3 uGlow;
        varying vec3 vWorld;
        void main() {
          float h = clamp(normalize(vWorld).y, 0.0, 1.0);
          vec3 glow = uGlow * pow(1.0 - h, 5.0) * 0.42;
          gl_FragColor = vec4(mix(uHorizon, uZenith, pow(h, 0.52)) + glow, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(geom, mat));
  }

  private buildPitch(moisture: number): void {
    const geom = new THREE.PlaneGeometry(PITCH.LENGTH + 14, PITCH.WIDTH + 14, 1, 1);
    geom.rotateX(-Math.PI / 2);

    this.grassMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uMoisture: { value: moisture },
        uTime: { value: 0 },
        uAmbient: { value: 0.44 },
        uSunTint: { value: new THREE.Color(0xfff6e5) },
        uLightPositions: {
          value: [
            new THREE.Vector3(-84, 58, -68),
            new THREE.Vector3(84, 58, -68),
            new THREE.Vector3(-84, 58, 68),
            new THREE.Vector3(84, 58, 68),
          ],
        },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uMoisture;
        uniform float uAmbient;
        uniform vec3 uSunTint;
        uniform vec3 uLightPositions[4];
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float lineSeg(vec2 p, vec2 a, vec2 b, float hw) {
          vec2 pa = p - a;
          vec2 ba = b - a;
          float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
          float d = length(pa - ba * h);
          return 1.0 - smoothstep(hw * 0.55, hw * 1.15, d);
        }

        float circleLine(vec2 p, vec2 c, float r, float hw) {
          float d = abs(length(p - c) - r);
          return 1.0 - smoothstep(hw * 0.55, hw * 1.15, d);
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float hl = 52.5;
          float hw = 34.0;

          // Mowing stripes (transverse + subtle longitudinal weave)
          float stripeX = step(0.0, sin(p.x * 0.5387));
          float stripeZ = step(0.0, sin(p.y * 0.554));
          vec3 grassDark = vec3(0.095, 0.285, 0.115);
          vec3 grassLight = vec3(0.145, 0.375, 0.155);
          vec3 base = mix(grassDark, grassLight, stripeX * 0.8 + stripeZ * 0.16);

          // Micro-blade texture (dual-scale so turf looks rich even in low corner-kick close-ups!)
          float blades = hash21(floor(p * 18.0));
          float microBlades = hash21(floor(p * 52.0));
          float patchN = valueNoise(p * 0.14);
          base *= 0.87 + blades * 0.15 + microBlades * 0.08;
          base = mix(base, base * vec3(0.74, 0.87, 0.80), patchN * (0.20 + uMoisture * 0.30));

          // Dynamic wear in 6-yard goal areas, penalty spots, and center spot
          float wearL = 1.0 - smoothstep(1.2, 7.2, length((p - vec2(-49.2, 0.0)) * vec2(1.0, 0.58)));
          float wearR = 1.0 - smoothstep(1.2, 7.2, length((p - vec2(49.2, 0.0)) * vec2(1.0, 0.58)));
          float wearC = 1.0 - smoothstep(0.6, 3.0, length(p));
          float wear = clamp((wearL + wearR + wearC * 0.45) * (0.55 + patchN * 0.5), 0.0, 0.72);
          vec3 dirt = vec3(0.24, 0.23, 0.14);
          base = mix(base, dirt, wear * 0.55);

          // Slightly darker outer grass apron
          float inside = step(abs(p.x), hl + 0.12) * step(abs(p.y), hw + 0.12);
          base = mix(base * 0.78, base, inside);

          // Crisp procedural FIFA pitch markings with organic painted chalk edge texture
          vec2 ap = abs(p);
          float lw = 0.12;
          float mark = 0.0;
          // Outer boundary
          mark = max(mark, lineSeg(ap, vec2(0.0, hw), vec2(hl, hw), lw));
          mark = max(mark, lineSeg(ap, vec2(hl, 0.0), vec2(hl, hw), lw));
          // Halfway line & center circle/spot
          mark = max(mark, lineSeg(ap, vec2(0.0, 0.0), vec2(0.0, hw), lw));
          mark = max(mark, circleLine(p, vec2(0.0, 0.0), 9.15, lw));
          mark = max(mark, 1.0 - smoothstep(0.18, 0.28, length(p)));
          // Penalty area (16.5m x 40.32m)
          mark = max(mark, lineSeg(ap, vec2(hl - 16.5, 0.0), vec2(hl - 16.5, 20.16), lw));
          mark = max(mark, lineSeg(ap, vec2(hl - 16.5, 20.16), vec2(hl, 20.16), lw));
          // Goal area (5.5m x 18.32m)
          mark = max(mark, lineSeg(ap, vec2(hl - 5.5, 0.0), vec2(hl - 5.5, 9.16), lw));
          mark = max(mark, lineSeg(ap, vec2(hl - 5.5, 9.16), vec2(hl, 9.16), lw));
          // Penalty spot & arc
          mark = max(mark, 1.0 - smoothstep(0.16, 0.25, length(ap - vec2(41.5, 0.0))));
          if (ap.x < hl - 16.5) {
            mark = max(mark, circleLine(ap, vec2(41.5, 0.0), 9.15, lw));
          }
          // Corner arcs
          if (ap.x <= hl && ap.y <= hw) {
            mark = max(mark, circleLine(ap, vec2(hl, hw), 1.0, lw));
          }
          // Organic grass blades poking gently through painted chalk lines (matches Reference Image 1!)
          float chalkNoise = 0.72 + 0.28 * valueNoise(p * 26.0) + (blades - 0.5) * 0.26;
          mark = clamp(mark * chalkNoise, 0.0, 1.0);

          vec3 col = mix(base, vec3(0.95, 0.96, 0.94), mark * 0.94);

          // Multi-floodlight diffuse & moisture-driven Blinn-Phong specular
          vec3 N = normalize(vec3((blades - 0.5) * 0.14 + (microBlades - 0.5) * 0.08, 1.0, (patchN - 0.5) * 0.10));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 lit = col * uAmbient;
          float shininess = mix(18.0, 82.0, uMoisture);
          float specStrength = mix(0.06, 0.34, uMoisture) * (1.0 - mark * 0.5);

          for (int i = 0; i < 4; i++) {
            vec3 Lvec = uLightPositions[i] - vWorldPos;
            float dist = length(Lvec);
            vec3 L = Lvec / dist;
            float atten = 1.0 / (1.0 + 0.000075 * dist * dist);
            float ndl = max(dot(N, L), 0.0);
            vec3 H = normalize(L + V);
            float spec = pow(max(dot(N, H), 0.0), shininess) * specStrength;
            lit += (col * ndl * 0.56 + uSunTint * spec) * atten;
          }

          // Subtle edge vignette for broadcast depth
          float rad = length(p / vec2(hl * 1.15, hw * 1.15));
          lit *= 1.0 - smoothstep(0.72, 1.28, rad) * 0.16;

          gl_FragColor = vec4(lit, 1.0);
        }
      `,
    });

    const pitch = new THREE.Mesh(geom, this.grassMaterial);
    pitch.position.y = 0;
    pitch.receiveShadow = true;
    this.scene.add(pitch);
  }

  private buildApronAndLedBoards(): void {
    // Dark synthetic perimeter track around the grass apron
    const apronGeom = new THREE.PlaneGeometry(PITCH.LENGTH + 38, PITCH.WIDTH + 38);
    apronGeom.rotateX(-Math.PI / 2);
    const apronMat = new THREE.MeshStandardMaterial({ color: 0x16202e, roughness: 0.9, metalness: 0.05 });
    const apron = new THREE.Mesh(apronGeom, apronMat);
    apron.position.y = -0.025;
    apron.receiveShadow = true;
    this.scene.add(apron);

    const ledMat = new THREE.MeshBasicMaterial({ map: this.ledTexture });
    const boardH = 1.05;
    const bx = PITCH.HALF_L + 4.4;
    const bz = PITCH.HALF_W + 3.8;

    const longGeom = new THREE.PlaneGeometry(bx * 2, boardH);
    const north = new THREE.Mesh(longGeom, ledMat);
    north.position.set(0, boardH / 2, -bz);
    this.scene.add(north);

    const south = new THREE.Mesh(longGeom, ledMat);
    south.rotation.y = Math.PI;
    south.position.set(0, boardH / 2, bz);
    this.scene.add(south);

    const shortGeom = new THREE.PlaneGeometry(bz * 2, boardH);
    const west = new THREE.Mesh(shortGeom, ledMat);
    west.rotation.y = Math.PI / 2;
    west.position.set(-bx, boardH / 2, 0);
    this.scene.add(west);

    const east = new THREE.Mesh(shortGeom, ledMat);
    east.rotation.y = -Math.PI / 2;
    east.position.set(bx, boardH / 2, 0);
    this.scene.add(east);

    // 4 Corner flags
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, side: THREE.DoubleSide, roughness: 0.6 });
    const poleGeom = new THREE.CylinderGeometry(0.025, 0.025, 1.5, 8);
    const clothGeom = new THREE.PlaneGeometry(0.42, 0.28);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const g = new THREE.Group();
        const pole = new THREE.Mesh(poleGeom, poleMat);
        pole.position.y = 0.75;
        g.add(pole);
        const cloth = new THREE.Mesh(clothGeom, flagMat);
        cloth.position.set(-sx * 0.21, 1.32, 0);
        g.add(cloth);
        g.position.set(sx * PITCH.HALF_L, 0, sz * PITCH.HALF_W);
        this.scene.add(g);
      }
    }
  }

  private buildGoals(): void {
    const postMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.38,
    });
    const stanchionMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.38,
      metalness: 0.72,
    });
    const anchorMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.85,
      metalness: 0.12,
    });
    const tensionBarMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.8,
    });

    const postGeom = new THREE.CylinderGeometry(0.068, 0.068, PITCH.GOAL_HEIGHT, 16);
    const barGeom = new THREE.CylinderGeometry(0.068, 0.068, PITCH.GOAL_WIDTH + 0.14, 16);
    barGeom.rotateX(Math.PI / 2);
    const cornerElbowGeom = new THREE.SphereGeometry(0.072, 12, 10);
    const anchorGeom = new THREE.CylinderGeometry(0.086, 0.095, 0.08, 12);
    const depthGeom = new THREE.CylinderGeometry(0.032, 0.032, PITCH.GOAL_DEPTH, 10);
    depthGeom.rotateZ(Math.PI / 2);
    const backPostGeom = new THREE.CylinderGeometry(0.032, 0.032, PITCH.GOAL_HEIGHT, 10);
    const rearRailGeom = new THREE.CylinderGeometry(0.034, 0.034, PITCH.GOAL_WIDTH, 12);
    rearRailGeom.rotateX(Math.PI / 2);
    const braceGeom = new THREE.CylinderGeometry(0.022, 0.022, 1.35, 8);

    for (const s of [-1, 1] as const) {
      const grp = new THREE.Group();
      const gx = s * PITCH.HALF_L;
      const hw = PITCH.GOAL_HALF_W;
      const gh = PITCH.GOAL_HEIGHT;
      const d = PITCH.GOAL_DEPTH;

      for (const zs of [-1, 1]) {
        const post = new THREE.Mesh(postGeom, postMat);
        post.position.set(gx, gh / 2, zs * hw);
        post.castShadow = !this.isSoftwareGl;
        grp.add(post);

        const anchor = new THREE.Mesh(anchorGeom, anchorMat);
        anchor.position.set(gx, 0.04, zs * hw);
        grp.add(anchor);

        const elbow = new THREE.Mesh(cornerElbowGeom, postMat);
        elbow.position.set(gx, gh, zs * hw);
        grp.add(elbow);

        // European D-frame rear stanchion support bars behind the net
        const topStrut = new THREE.Mesh(depthGeom, stanchionMat);
        topStrut.position.set(gx + s * (d / 2), gh, zs * hw);
        grp.add(topStrut);

        const botStrut = new THREE.Mesh(depthGeom, anchorMat);
        botStrut.position.set(gx + s * (d / 2), 0.035, zs * hw);
        grp.add(botStrut);

        const backPost = new THREE.Mesh(backPostGeom, stanchionMat);
        backPost.position.set(gx + s * d, gh / 2, zs * hw);
        grp.add(backPost);

        // Diagonal rear steel tension stanchions for authentic stadium architecture
        const rearBrace = new THREE.Mesh(braceGeom, tensionBarMat);
        rearBrace.position.set(gx + s * (d + 0.35), 0.55, zs * hw);
        rearBrace.rotation.z = s * 0.45;
        grp.add(rearBrace);

        // Top corner rear bracket
        const topBackCap = new THREE.Mesh(cornerElbowGeom, stanchionMat);
        topBackCap.scale.setScalar(0.65);
        topBackCap.position.set(gx + s * d, gh, zs * hw);
        grp.add(topBackCap);
      }

      const bar = new THREE.Mesh(barGeom, postMat);
      bar.position.set(gx, gh, 0);
      bar.castShadow = !this.isSoftwareGl;
      grp.add(bar);

      const backTop = new THREE.Mesh(rearRailGeom, stanchionMat);
      backTop.position.set(gx + s * d, gh, 0);
      grp.add(backTop);

      const backBot = new THREE.Mesh(rearRailGeom, anchorMat);
      backBot.position.set(gx + s * d, 0.035, 0);
      grp.add(backBot);

      this.scene.add(grp);
    }
  }

  /** Helper returning point & outward normal on a true rounded-rectangle stadium bowl (always 10m+ outside corner flags!) */
  private sampleBowlPerimeter(t: number, expand: number, outPos: THREE.Vector2, outNorm: THREE.Vector2): void {
    const rx = PITCH.HALF_L + 11.5 + expand;
    const rz = PITCH.HALF_W + 10.5 + expand;
    const cr = 10.5 + expand * 0.36;
    const sx = rx - cr;
    const sz = rz - cr;
    const qArc = 0.5 * Math.PI * cr;
    const straightX = 2 * sx;
    const straightZ = 2 * sz;
    const perim = 2 * straightX + 2 * straightZ + 4 * qArc;

    let d = ((t % 1) + 1) % 1 * perim;

    // Walk counter-clockwise starting at (+sx, +rz) along east corner -> north -> west -> south
    if (d < straightZ) {
      outPos.set(rx, -sz + d);
      outNorm.set(1, 0);
      return;
    }
    d -= straightZ;
    if (d < qArc) {
      const a = (d / qArc) * (Math.PI * 0.5);
      outPos.set(sx + Math.cos(a) * cr, sz + Math.sin(a) * cr);
      outNorm.set(Math.cos(a), Math.sin(a));
      return;
    }
    d -= qArc;
    if (d < straightX) {
      outPos.set(sx - d, rz);
      outNorm.set(0, 1);
      return;
    }
    d -= straightX;
    if (d < qArc) {
      const a = Math.PI * 0.5 + (d / qArc) * (Math.PI * 0.5);
      outPos.set(-sx + Math.cos(a) * cr, sz + Math.sin(a) * cr);
      outNorm.set(Math.cos(a), Math.sin(a));
      return;
    }
    d -= qArc;
    if (d < straightZ) {
      outPos.set(-rx, sz - d);
      outNorm.set(-1, 0);
      return;
    }
    d -= straightZ;
    if (d < qArc) {
      const a = Math.PI + (d / qArc) * (Math.PI * 0.5);
      outPos.set(-sx + Math.cos(a) * cr, -sz + Math.sin(a) * cr);
      outNorm.set(Math.cos(a), Math.sin(a));
      return;
    }
    d -= qArc;
    if (d < straightX) {
      outPos.set(-sx + d, -rz);
      outNorm.set(0, -1);
      return;
    }
    d -= straightX;
    const a = Math.PI * 1.5 + Math.min(1, d / qArc) * (Math.PI * 0.5);
    outPos.set(sx + Math.cos(a) * cr, -sz + Math.sin(a) * cr);
    outNorm.set(Math.cos(a), Math.sin(a));
  }

  private buildMonumentalBowl(): void {
    const segments = 64;
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x111a28, roughness: 0.9, metalness: 0.08 });
    const fasciaMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.35 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      roughness: 0.32,
      metalness: 0.72,
      side: THREE.DoubleSide,
    });
    const accentBandMat = new THREE.MeshBasicMaterial({ color: 0x2ef296 });

    // 3 stacked seating tiers + fascia rings + cantilevered roof ring
    const tiers = [
      { innerExp: 0, outerExp: 14, y0: 0.9, y1: 9.8 },
      { innerExp: 12.5, outerExp: 26, y0: 11.4, y1: 21.5 },
      { innerExp: 24.5, outerExp: 37, y0: 23.2, y1: 33.8 },
    ];

    for (const tier of tiers) {
      this.addSweptRing(segments, tier.innerExp, tier.outerExp, tier.y0, tier.y1, concreteMat);
      // Front fascia wall
      this.addSweptRing(segments, tier.innerExp, tier.innerExp + 0.3, tier.y0 - 1.5, tier.y0, fasciaMat);
      // Subtle LED ribbon between tiers
      if (tier.y0 > 5) {
        this.addSweptRing(segments, tier.innerExp - 0.15, tier.innerExp - 0.1, tier.y0 - 1.2, tier.y0 - 0.85, accentBandMat);
      }
    }

    // Outer stadium vertical facade shell
    const facadeMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.45, metalness: 0.58, side: THREE.DoubleSide });
    this.addSweptRing(segments, 37, 37.8, -0.5, 38.5, facadeMat);

    // Metallic cantilevered roof canopy (swept inward over all 3 tiers)
    this.addSweptRing(segments, 3.5, 38.2, 39.2, 36.8, roofMat);

    // Radial structural steel roof trusses (InstancedMesh)
    const trussCount = 32;
    const trussGeom = new THREE.BoxGeometry(0.65, 1.35, 34.5);
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.82 });
    const trusses = new THREE.InstancedMesh(trussGeom, trussMat, trussCount);
    const pIn = new THREE.Vector2();
    const pOut = new THREE.Vector2();
    const nrm = new THREE.Vector2();
    for (let i = 0; i < trussCount; i++) {
      const t = i / trussCount;
      this.sampleBowlPerimeter(t, 4.5, pIn, nrm);
      this.sampleBowlPerimeter(t, 37.5, pOut, nrm);
      const mx = (pIn.x + pOut.x) * 0.5;
      const mz = (pIn.y + pOut.y) * 0.5;
      const angle = Math.atan2(pOut.x - pIn.x, pOut.y - pIn.y);
      _pos.set(mx, 37.4, mz);
      _quat.setFromAxisAngle(_up, angle);
      _scale.set(1, 1, pIn.distanceTo(pOut) / 34.5);
      _mat4.compose(_pos, _quat, _scale);
      trusses.setMatrixAt(i, _mat4);
    }
    trusses.instanceMatrix.needsUpdate = true;
    trusses.computeBoundingSphere();
    this.scene.add(trusses);
  }

  /** Monumental suspended stadium jumbotrons at both ends with live scoreboard Canvas 2D texture */
  private buildJumbotron(): void {
    this.jumbotronCanvas = document.createElement('canvas');
    this.jumbotronCanvas.width = 512;
    this.jumbotronCanvas.height = 192;
    this.jumbotronCtx = this.jumbotronCanvas.getContext('2d')!;
    this.jumbotronTexture = new THREE.CanvasTexture(this.jumbotronCanvas);
    this.jumbotronTexture.colorSpace = THREE.SRGBColorSpace;
    this.updateJumbotron('SOL', 'IBE', 0, 0, "00'");

    const housingMat = new THREE.MeshStandardMaterial({ color: 0x090f18, roughness: 0.45, metalness: 0.72 });
    const trimMat = new THREE.MeshBasicMaterial({ color: 0x2ef296 });
    const screenMat = new THREE.MeshBasicMaterial({ map: this.jumbotronTexture });
    const hangerMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.8 });

    const bodyGeom = new THREE.BoxGeometry(1.1, 6.2, 16.4);
    const screenGeom = new THREE.PlaneGeometry(15.2, 5.4);
    const trimGeom = new THREE.BoxGeometry(1.18, 0.22, 16.6);
    const hangerGeom = new THREE.CylinderGeometry(0.16, 0.16, 12.5, 6);

    for (const s of [-1, 1] as const) {
      const grp = new THREE.Group();
      grp.position.set(s * 64.5, 25.5, 0);
      if (s === -1) grp.rotation.y = Math.PI;

      grp.add(new THREE.Mesh(bodyGeom, housingMat));
      const topTrim = new THREE.Mesh(trimGeom, trimMat);
      topTrim.position.y = 3.2;
      grp.add(topTrim);
      const botTrim = new THREE.Mesh(trimGeom, trimMat);
      botTrim.position.y = -3.2;
      grp.add(botTrim);

      const screen = new THREE.Mesh(screenGeom, screenMat);
      screen.rotation.y = -Math.PI / 2;
      screen.position.x = -0.62;
      grp.add(screen);

      for (const hz of [-5.8, 5.8]) {
        const hanger = new THREE.Mesh(hangerGeom, hangerMat);
        hanger.position.set(0, 9.2, hz);
        grp.add(hanger);
      }

      this.scene.add(grp);
    }
  }

  updateJumbotron(homeShort: string, awayShort: string, hg: number, ag: number, minuteStr: string): void {
    if (!this.jumbotronCtx) return;
    const key = `${homeShort}|${awayShort}|${hg}|${ag}|${minuteStr}`;
    if (key === this.lastJumbotronKey) return;
    this.lastJumbotronKey = key;

    const ctx = this.jumbotronCtx;
    const w = this.jumbotronCanvas.width;
    const h = this.jumbotronCanvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#040a12');
    grad.addColorStop(0.5, '#072227');
    grad.addColorStop(1, '#040a12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Neon mint diagonal stripes matching FC 27 arena mood
    ctx.strokeStyle = 'rgba(46, 242, 150, 0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, h - 22);
    ctx.lineTo(w, 22);
    ctx.stroke();

    ctx.fillStyle = '#2ef296';
    ctx.font = '800 22px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FC 27 MONUMENTAL · EN VIVO', w / 2, 34);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 58px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(homeShort, 178, 114);
    ctx.textAlign = 'left';
    ctx.fillText(awayShort, 334, 114);

    ctx.fillStyle = '#07131a';
    ctx.fillRect(192, 62, 128, 72);
    ctx.strokeStyle = '#2ef296';
    ctx.lineWidth = 3;
    ctx.strokeRect(192, 62, 128, 72);

    ctx.fillStyle = '#2ef296';
    ctx.font = '800 56px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${hg} - ${ag}`, w / 2, 116);

    ctx.fillStyle = '#f5c542';
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(minuteStr, w / 2, 168);

    this.jumbotronTexture.needsUpdate = true;
  }

  private addSweptRing(
    segments: number,
    innerExp: number,
    outerExp: number,
    y0: number,
    y1: number,
    material: THREE.Material,
  ): void {
    const positions: number[] = [];
    const indices: number[] = [];
    const p0 = new THREE.Vector2();
    const p1 = new THREE.Vector2();
    const nrm = new THREE.Vector2();

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      this.sampleBowlPerimeter(t, innerExp, p0, nrm);
      this.sampleBowlPerimeter(t, outerExp, p1, nrm);
      positions.push(p0.x, y0, p0.y);
      positions.push(p1.x, y1, p1.y);
    }
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    const mesh = new THREE.Mesh(geom, material);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private buildFloodlightTowers(): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.85 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff8eb });

    // Volumetric cone beam shader (AdditiveBlending, soft Fresnel + axial fade)
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: this.beamUniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float axial = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, 1.0 - vUv.y);
          float edge = pow(abs(dot(vNormal, vViewDir)), 1.55);
          float alpha = axial * edge * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    const corners = [
      [-84, -68],
      [84, -68],
      [-84, 68],
      [84, 68],
    ];

    const mastGeom = new THREE.CylinderGeometry(0.65, 1.45, 58, 8);
    const headGeom = new THREE.BoxGeometry(10.5, 4.6, 1.2);
    const bulbGeom = new THREE.PlaneGeometry(9.8, 3.9);
    const beamGeom = new THREE.ConeGeometry(30, 98, 16, 1, true);
    beamGeom.translate(0, -49, 0);
    beamGeom.rotateX(-Math.PI / 2);

    for (const [cx, cz] of corners) {
      const tower = new THREE.Group();
      tower.position.set(cx, 0, cz);

      const mast = new THREE.Mesh(mastGeom, steelMat);
      mast.position.y = 29;
      tower.add(mast);

      const head = new THREE.Group();
      head.position.set(0, 58, 0);
      head.lookAt(0, 0, 0);

      const frame = new THREE.Mesh(headGeom, steelMat);
      head.add(frame);

      const bulbs = new THREE.Mesh(bulbGeom, bulbMat);
      bulbs.position.z = 0.65;
      head.add(bulbs);

      const beam = new THREE.Mesh(beamGeom, beamMat);
      beam.position.z = 0.8;
      head.add(beam);

      tower.add(head);
      this.scene.add(tower);
    }
  }

  /**
   * Pure-TS merged humanoid spectator geometry (1 draw call for 15,000 fans).
   * Vertex attribute `aPart`:
   *   0.0 = dark pants / legs
   *   1.0 = club jersey torso, shoulders & sleeves (uses instanceColor)
   *   2.0 = skin tone (neck & oval head)
   *   3.0 = natural hair cap
   */
  private buildHumanSpectatorGeometry(): THREE.BufferGeometry {
    const parts: Array<{ geo: THREE.BufferGeometry; partId: number }> = [];

    const addPart = (
      raw: THREE.BufferGeometry,
      partId: number,
      tx: number,
      ty: number,
      tz: number,
      sx = 1,
      sy = 1,
      sz = 1,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      raw.scale(sx, sy, sz);
      if (rx) raw.rotateX(rx);
      if (ry) raw.rotateY(ry);
      if (rz) raw.rotateZ(rz);
      raw.translate(tx, ty, tz);
      const nonIdx = raw.index ? raw.toNonIndexed() : raw;
      raw.dispose !== undefined && raw.index && raw.dispose();
      // Keep only position + normal so merge buffers match 100%
      nonIdx.deleteAttribute('uv');
      parts.push({ geo: nonIdx, partId });
    };

    // Seated legs / lap (tucked nicely facing forward +Z toward pitch — 12 tris)
    addPart(new THREE.BoxGeometry(0.26, 0.14, 0.22), 0.0, 0, 0.10, 0.06);

    // Broad athletic upper torso & shoulder slope (5-sided tapered cylinder + shoulder ridge)
    addPart(new THREE.CylinderGeometry(0.175, 0.14, 0.36, 6), 1.0, 0, 0.32, -0.02, 1.24, 1, 0.78);

    // Sleeved arms (compact 4-sided prisms tucked neatly, lift slightly when cheering)
    addPart(new THREE.CylinderGeometry(0.044, 0.038, 0.23, 4), 1.0, -0.205, 0.35, 0.0, 1, 1, 1, -0.18, 0, 0.12);
    addPart(new THREE.CylinderGeometry(0.044, 0.038, 0.23, 4), 1.0, 0.205, 0.35, 0.0, 1, 1, 1, -0.18, 0, -0.12);

    // Sculpted oval head (skin)
    addPart(new THREE.SphereGeometry(0.082, 6, 5), 2.0, 0, 0.59, -0.005, 0.92, 1.12, 1.02);

    // Subtle rounded hair cap sitting cleanly on upper cranium
    addPart(new THREE.SphereGeometry(0.086, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.56), 3.0, 0, 0.60, -0.012, 0.94, 1.08, 1.04, -0.18);

    // Compute total vertices
    let totalVerts = 0;
    for (const p of parts) {
      totalVerts += p.geo.attributes.position.count;
    }
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const partIds = new Float32Array(totalVerts);

    let offset = 0;
    for (const p of parts) {
      const posAttr = p.geo.attributes.position as THREE.BufferAttribute;
      const nrmAttr = p.geo.attributes.normal as THREE.BufferAttribute;
      positions.set(posAttr.array as Float32Array, offset * 3);
      normals.set(nrmAttr.array as Float32Array, offset * 3);
      partIds.fill(p.partId, offset, offset + posAttr.count);
      offset += posAttr.count;
      p.geo.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setAttribute('aPart', new THREE.BufferAttribute(partIds, 1));
    return merged;
  }

  /**
   * 15,000 individual humanoid InstancedMesh spectators distributed across the 3 curved tiers.
   * Uses onBeforeCompile to color pants/jersey/skin/hair per body part and animate jumps/arms on GPU.
   */
  private buildInstancedCrowd(): void {
    const geom = this.buildHumanSpectatorGeometry();

    const phases = new Float32Array(MAX_CROWD_COUNT);
    for (let i = 0; i < MAX_CROWD_COUNT; i++) {
      phases[i] = Math.random() * Math.PI * 2;
    }
    geom.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.03,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.crowdUniforms.uTime;
      shader.uniforms.uExcitement = this.crowdUniforms.uExcitement;
      shader.vertexShader =
        `attribute float aPhase;\nattribute float aPart;\nvarying float vPart;\nvarying float vPhase;\nuniform float uTime;\nuniform float uExcitement;\n` +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vPart = aPart;
        vPhase = aPhase;
        float wave = sin(uTime * (2.6 + uExcitement * 5.8) + aPhase);
        float jump = max(0.0, wave) * (0.02 + uExcitement * 0.24);
        float isArm = step(0.145, abs(position.x)) * step(0.22, position.y) * step(position.y, 0.48);
        float cheer = max(0.0, sin(uTime * 6.5 + aPhase * 1.7)) * (0.04 + uExcitement * 0.26);
        transformed.y += jump + isArm * cheer;
        transformed.z += sin(uTime * 2.2 + aPhase * 1.3) * 0.015 * step(0.25, position.y);
        `,
      );
      shader.fragmentShader =
        `varying float vPart;\nvarying float vPhase;\n` +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float h = fract(sin(vPhase * 43.17) * 43758.5453);
        float h2 = fract(sin(vPhase * 17.89) * 19532.1137);
        if (vPart < 0.5) {
          // Dark trousers / denim
          vec3 pantsCol = mix(vec3(0.06, 0.08, 0.12), vec3(0.15, 0.19, 0.28), h);
          diffuseColor.rgb = pantsCol;
        } else if (vPart > 1.5 && vPart < 2.5) {
          // Varied realistic skin tones
          vec3 skinA = vec3(0.86, 0.68, 0.54);
          vec3 skinB = vec3(0.68, 0.47, 0.34);
          vec3 skinC = vec3(0.41, 0.26, 0.17);
          diffuseColor.rgb = h < 0.55 ? mix(skinA, skinB, h / 0.55) : mix(skinB, skinC, (h - 0.55) / 0.45);
        } else if (vPart >= 2.5) {
          // Natural hair colors
          vec3 hairDark = vec3(0.07, 0.055, 0.045);
          vec3 hairBrown = vec3(0.24, 0.15, 0.09);
          vec3 hairBlond = vec3(0.55, 0.40, 0.22);
          diffuseColor.rgb = h2 < 0.58 ? hairDark : h2 < 0.88 ? hairBrown : hairBlond;
        }
        // vPart in [0.5, 1.5] keeps vibrant club jersey instanceColor
        `,
      );
    };

    const mesh = new THREE.InstancedMesh(geom, mat, MAX_CROWD_COUNT);
    mesh.frustumCulled = false;

    const tiers = [
      { innerExp: 1.0, outerExp: 13.4, y0: 1.35, y1: 9.4, rows: 10, share: 0.34 },
      { innerExp: 13.2, outerExp: 25.2, y0: 11.9, y1: 21.1, rows: 10, share: 0.34 },
      { innerExp: 25.2, outerExp: 36.2, y0: 23.7, y1: 33.4, rows: 10, share: 0.32 },
    ];

    const p2 = new THREE.Vector2();
    const n2 = new THREE.Vector2();
    const palette = [0xe11d48, 0xf8fafc, 0x1d4ed8, 0x334155, 0x94a3b8, 0xf59e0b, 0x0f172a, 0xbe123c];

    let idx = 0;
    for (let ti = 0; ti < tiers.length; ti++) {
      const tier = tiers[ti];
      const tierCount = ti === tiers.length - 1 ? MAX_CROWD_COUNT - idx : Math.floor(MAX_CROWD_COUNT * tier.share);
      const perRow = Math.ceil(tierCount / tier.rows);

      for (let r = 0; r < tier.rows && idx < MAX_CROWD_COUNT; r++) {
        const rv = r / (tier.rows - 1);
        const exp = tier.innerExp + (tier.outerExp - tier.innerExp) * rv;
        const y = tier.y0 + (tier.y1 - tier.y0) * rv;

        for (let c = 0; c < perRow && idx < MAX_CROWD_COUNT; c++) {
          const t = (c + (r % 2) * 0.5) / perRow;
          this.sampleBowlPerimeter(t, exp, p2, n2);
          _pos.set(p2.x, y, p2.y);
          const yaw = Math.atan2(-p2.x, -p2.y);
          _quat.setFromAxisAngle(_up, yaw);
          const sy = 0.88 + Math.random() * 0.22;
          _scale.set(0.92 + Math.random() * 0.16, sy, 0.92 + Math.random() * 0.12);
          _mat4.compose(_pos, _quat, _scale);
          mesh.setMatrixAt(idx, _mat4);

          // Away fans clustered on the east end (+X), home fans everywhere else
          const isAwaySector = p2.x > 46;
          let hex: number;
          const rnd = Math.random();
          if (isAwaySector) {
            hex = rnd < 0.65 ? 0x1d4ed8 : rnd < 0.85 ? 0xf8fafc : 0x334155;
          } else {
            hex = rnd < 0.52 ? 0xe11d48 : rnd < 0.72 ? 0xf8fafc : palette[Math.floor(rnd * palette.length)];
          }
          _color.setHex(hex).offsetHSL(0, 0, (Math.random() - 0.5) * 0.1);
          mesh.setColorAt(idx, _color);
          idx++;
        }
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    this.crowdMesh = mesh;
    this.scene.add(mesh);
  }

  /** 40 giant flags & banners in the lower tier animated via combined sinusoidal waves in Vertex Shader */
  private buildWavingFlags(): void {
    const geom = new THREE.PlaneGeometry(4.2, 2.2, 10, 4);
    this.flagMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHomeColor: { value: new THREE.Color(this.ledHomeColor) },
        uAwayColor: { value: new THREE.Color(this.ledAwayColor) },
      },
      side: THREE.DoubleSide,
      vertexShader: `
        uniform float uTime;
        attribute float aFlagSeed;
        varying vec2 vUv;
        varying float vSeed;
        void main() {
          vUv = uv;
          vSeed = aFlagSeed;
          vec3 pos = position;
          float pin = uv.x; // pinned along left edge (u = 0)
          float gust = sin(uv.x * 5.2 - uTime * 3.8 + aFlagSeed * 6.28) * 0.34
                     + sin(uv.y * 4.1 - uTime * 5.4 + aFlagSeed * 3.14) * 0.14;
          pos.z += gust * pin;
          pos.y += sin(uv.x * 3.0 - uTime * 2.6 + aFlagSeed * 4.0) * 0.12 * pin;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uHomeColor;
        uniform vec3 uAwayColor;
        varying vec2 vUv;
        varying float vSeed;
        void main() {
          vec3 primary = vSeed > 0.72 ? uAwayColor : uHomeColor;
          vec3 secondary = vec3(0.95, 0.96, 0.98);
          float stripe = step(0.32, vUv.y) * step(vUv.y, 0.68);
          vec3 col = mix(primary, secondary, stripe * 0.85);
          float shade = 0.82 + 0.18 * sin(vUv.x * 12.0);
          gl_FragColor = vec4(col * shade, 1.0);
        }
      `,
    });

    const p2 = new THREE.Vector2();
    const n2 = new THREE.Vector2();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.5 });
    const poleGeom = new THREE.CylinderGeometry(0.05, 0.05, 4.6, 6);

    for (let i = 0; i < 40; i++) {
      const t = i / 40;
      this.sampleBowlPerimeter(t, 4.2, p2, n2);
      const cloneGeom = geom.clone();
      const count = cloneGeom.attributes.position.count;
      const seedAttr = new Float32Array(count);
      const isAway = p2.x > 46;
      seedAttr.fill(isAway ? 0.8 + (i % 5) * 0.03 : (i / 40) * 0.68);
      cloneGeom.setAttribute('aFlagSeed', new THREE.BufferAttribute(seedAttr, 1));

      const grp = new THREE.Group();
      grp.position.set(p2.x, 4.8, p2.y);
      grp.rotation.y = Math.atan2(-p2.x, -p2.y) + Math.PI / 2;

      const pole = new THREE.Mesh(poleGeom, poleMat);
      pole.position.set(-2.1, -0.6, 0);
      grp.add(pole);

      const banner = new THREE.Mesh(cloneGeom, this.flagMaterial);
      banner.position.set(0, 0.6, 0);
      grp.add(banner);

      this.scene.add(grp);
    }
  }

  private redrawLedBoard(): void {
    const ctx = this.ledCtx;
    const w = this.ledCanvas.width;
    const h = this.ledCanvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#04121b');
    grad.addColorStop(0.5, '#072a32');
    grad.addColorStop(1, '#04121b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Electric cyan + neon mint FC 27 arena perimeter strips
    ctx.fillStyle = '#06b6d4';
    ctx.fillRect(0, 0, w, 6);
    ctx.fillStyle = '#2ef296';
    ctx.fillRect(0, h - 6, w, 6);

    const blocks = [
      { text: 'FC 27 MONUMENTAL', bg: '#06b6d4', fg: '#041016' },
      { text: `${this.ledHomeName}  VS  ${this.ledAwayName}`, bg: '#081b24', fg: '#2ef296' },
      { text: 'LIGA NACIONAL · PRÓXIMA GENERACIÓN', bg: '#2ef296', fg: '#041016' },
      { text: 'ESTADIO MONUMENTAL · 85.400', bg: '#081520', fg: '#f5c542' },
    ];

    const bw = w / blocks.length;
    ctx.font = '800 24px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      ctx.fillStyle = b.bg;
      ctx.fillRect(i * bw + 4, 8, bw - 8, h - 16);
      // Subtle diagonal chevron sheen
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(i * bw + 18, 8);
      ctx.lineTo(i * bw + 48, 8);
      ctx.lineTo(i * bw + 26, h - 8);
      ctx.lineTo(i * bw - 4, h - 8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = b.fg;
      ctx.fillText(b.text, i * bw + bw / 2, h / 2 + 1, bw - 26);
    }
    this.ledTexture.needsUpdate = true;
  }

  setMatchBranding(homeName: string, awayName: string, homeColor: string, awayColor: string): void {
    this.ledHomeName = homeName.toUpperCase();
    this.ledAwayName = awayName.toUpperCase();
    this.ledHomeColor = homeColor;
    this.ledAwayColor = awayColor;
    this.flagMaterial.uniforms.uHomeColor.value.set(homeColor);
    this.flagMaterial.uniforms.uAwayColor.value.set(awayColor);
    this.redrawLedBoard();
  }

  applyLightingPreset(preset: LightingPreset): void {
    if (preset === 'sunset') {
      this.scene.background = new THREE.Color(0x2a2136);
      this.scene.fog = new THREE.FogExp2(0x3a2a3f, 0.0021);
      this.skyUniforms.uHorizon.value.set(0xe07b42);
      this.skyUniforms.uZenith.value.set(0x1b2447);
      this.skyUniforms.uGlow.value.set(0xffbe6b);
      this.hemiLight.color.set(0xffd6a5);
      this.hemiLight.groundColor.set(0x283618);
      this.hemiLight.intensity = 1.05;
      this.keyLight.color.set(0xffc98a);
      this.keyLight.intensity = 2.65;
      this.keyLight.position.set(-55, 36, 42);
      this.fillLight.color.set(0x93c5fd);
      this.fillLight.intensity = 0.72;
      this.rimLight.color.set(0xffe0b2);
      this.rimLight.intensity = 1.2;
      this.beamUniforms.uOpacity.value = 0.075;
      this.beamUniforms.uColor.value.set(0xffdfa8);
      this.grassMaterial.uniforms.uAmbient.value = 0.48;
      this.grassMaterial.uniforms.uSunTint.value.set(0xffd49e);
    } else if (preset === 'day') {
      this.scene.background = new THREE.Color(0x7fb4e6);
      this.scene.fog = new THREE.FogExp2(0x93bde2, 0.0014);
      this.skyUniforms.uHorizon.value.set(0xb2d7f5);
      this.skyUniforms.uZenith.value.set(0x2665c4);
      this.skyUniforms.uGlow.value.set(0xfff4d6);
      this.hemiLight.color.set(0xdbeeff);
      this.hemiLight.groundColor.set(0x385e2a);
      this.hemiLight.intensity = 1.25;
      this.keyLight.color.set(0xfff9ee);
      this.keyLight.intensity = 2.95;
      this.keyLight.position.set(42, 86, 46);
      this.fillLight.color.set(0xcbe4ff);
      this.fillLight.intensity = 1.15;
      this.rimLight.color.set(0xffffff);
      this.rimLight.intensity = 0.65;
      this.beamUniforms.uOpacity.value = 0.0;
      this.grassMaterial.uniforms.uAmbient.value = 0.62;
      this.grassMaterial.uniforms.uSunTint.value.set(0xfffdf5);
    } else {
      // Dramatic PS5 Night Match
      this.scene.background = new THREE.Color(0x091326);
      this.scene.fog = new THREE.FogExp2(0x091326, 0.0022);
      this.skyUniforms.uHorizon.value.set(0x0c1b33);
      this.skyUniforms.uZenith.value.set(0x02060e);
      this.skyUniforms.uGlow.value.set(0x22d3ee);
      this.hemiLight.color.set(0x8fb8ff);
      this.hemiLight.groundColor.set(0x1b3a1f);
      this.hemiLight.intensity = 0.92;
      this.keyLight.color.set(0xfff2dc);
      this.keyLight.intensity = 2.45;
      this.keyLight.position.set(42, 74, 48);
      this.fillLight.color.set(0x9bd0ff);
      this.fillLight.intensity = 0.9;
      this.rimLight.color.set(0x7ef3d4);
      this.rimLight.intensity = 0.9;
      this.beamUniforms.uOpacity.value = 0.14;
      this.beamUniforms.uColor.value.set(0xfff6e5);
      this.grassMaterial.uniforms.uAmbient.value = 0.44;
      this.grassMaterial.uniforms.uSunTint.value.set(0xfff6e5);
    }
  }

  applySettings(settings: EngineSettings): void {
    this.grassMaterial.uniforms.uMoisture.value = settings.moisture;
    this.applyLightingPreset(settings.lightingPreset);
    const count = Math.max(2000, Math.round(MAX_CROWD_COUNT * settings.crowdDensity));
    this.crowdMesh.count = count;

    if (!this.isSoftwareGl) {
      const mapSize = settings.shadowQuality === 'high' ? 2048 : settings.shadowQuality === 'medium' ? 1024 : 512;
      if (this.keyLight.shadow.mapSize.width !== mapSize) {
        this.keyLight.shadow.mapSize.set(mapSize, mapSize);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
      this.renderer.shadowMap.enabled = true;
    }
  }

  setExcitement(level: number): void {
    this.crowdUniforms.uExcitement.value = Math.max(0.1, Math.min(1, level));
  }

  triggerGoalCelebration(side: TeamSide): void {
    const gx = side === 'home' ? PITCH.HALF_L + 1.2 : -PITCH.HALF_L - 1.2;
    const col = side === 'home' ? 0x84cc16 : 0xf59e0b;
    this.particles.burst(gx, 2.2, -3.2, 32, 9.5, col, 1.4, 1.6);
    this.particles.burst(gx, 2.2, 3.2, 32, 9.5, 0xffffff, 1.4, 1.6);
  }

  update(dt: number, elapsed: number): void {
    this.crowdUniforms.uTime.value = elapsed;
    this.flagMaterial.uniforms.uTime.value = elapsed;
    this.grassMaterial.uniforms.uTime.value = elapsed;

    // Smooth LED perimeter scroll
    this.ledAccum += dt;
    if (this.ledAccum >= 0.04) {
      this.ledScroll = (this.ledScroll + this.ledAccum * 0.065) % 1;
      this.ledTexture.offset.x = this.ledScroll;
      this.ledAccum = 0;
    }

    this.homeNet.update(dt, elapsed);
    this.awayNet.update(dt, elapsed);
    this.particles.update(dt);
  }

  handleResize(): void {
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.envRT.dispose();
    this.ledTexture.dispose();
    this.jumbotronTexture?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
