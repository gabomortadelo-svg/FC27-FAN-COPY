import * as THREE from 'three';
import { PlayerRig } from './player_rig';
import type { PlayerProfile } from './types';

export interface KitPalette {
  primaryColor: string;
  secondaryColor: string;
  gkColor: string;
}

const PORTRAIT_W = 240;
const PORTRAIT_H = 290;

const portraitCache = new Map<string, string>();

let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedScene: THREE.Scene | null = null;
let sharedCamera: THREE.PerspectiveCamera | null = null;
let sharedRig: PlayerRig | null = null;

function createPortraitLighting(scene: THREE.Scene): void {
  const hemi = new THREE.HemisphereLight(0xe6f0fa, 0x162b26, 1.05);
  scene.add(hemi);

  // Warm broadcast key light sculpting nose bridge, cheekbones & parted lips
  const key = new THREE.DirectionalLight(0xfff1dc, 2.5);
  key.position.set(1.8, 2.3, 2.9);
  scene.add(key);

  // Subtle warm skin subsurface bounce from lower-front-left
  const bounce = new THREE.DirectionalLight(0xffcfb0, 0.52);
  bounce.position.set(-1.5, 0.5, 2.4);
  scene.add(bounce);

  // Cool emerald-slate studio fill matching PS5 FC squad menu
  const fill = new THREE.DirectionalLight(0x98d8c8, 0.72);
  fill.position.set(-2.5, 1.6, 1.6);
  scene.add(fill);

  // Crisp signature FC 27 emerald rim outlining hair & sloped shoulders
  const rim = new THREE.DirectionalLight(0x2ef296, 1.55);
  rim.position.set(-0.8, 2.2, -2.5);
  scene.add(rim);
}

function ensureSharedStudio(seedProfile: PlayerProfile, kit: KitPalette): {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: PlayerRig;
} | null {
  if (typeof document === 'undefined') return null;

  if (!sharedRenderer) {
    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(1);
      renderer.setSize(PORTRAIT_W, PORTRAIT_H, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);

      const scene = new THREE.Scene();
      createPortraitLighting(scene);

      const camera = new THREE.PerspectiveCamera(26, PORTRAIT_W / PORTRAIT_H, 0.1, 20);
      const rig = new PlayerRig({
        profile: { ...seedProfile },
        side: 'home',
        primaryColor: kit.primaryColor,
        secondaryColor: kit.secondaryColor,
        gkColor: kit.gkColor,
        castShadow: false,
      });
      scene.add(rig.root);

      sharedRenderer = renderer;
      sharedScene = scene;
      sharedCamera = camera;
      sharedRig = rig;
    } catch {
      return null;
    }
  }

  return {
    renderer: sharedRenderer!,
    scene: sharedScene!,
    camera: sharedCamera!,
    rig: sharedRig!,
  };
}

/**
 * Generates (and caches) a crisp transparent PNG 3D portrait using a single shared offscreen WebGLRenderer
 * so player card grids can display 17+ real 3D character previews with zero WebGL context bloat.
 */
export function renderPlayerCardPortrait(profile: PlayerProfile, kit: KitPalette): string | null {
  const key = `${profile.id}|${profile.skinTone}|${profile.hairColor}|${kit.primaryColor}|${kit.secondaryColor}|${kit.gkColor}`;
  const cached = portraitCache.get(key);
  if (cached) return cached;

  const studio = ensureSharedStudio(profile, kit);
  if (!studio) return null;

  const { renderer, scene, camera, rig } = studio;
  // Clone profile before passing to setKit so shared rig doesn't mutate caller state
  rig.setKit({ ...profile }, kit.primaryColor, kit.secondaryColor, kit.gkColor);
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, -0.22, 0);

  // Neutral athletic broadcast stance with eyes cleanly open looking near the camera
  rig.update({
    dt: 0.016,
    elapsed: 1.4,
    speed: 0,
    maxSpeed: 8,
    turnRate: 0,
    decelerating: false,
    stamina: 1,
    state: 'idle',
    stateTime: 0.4,
    pointingForPass: false,
    impactGrimace: 0,
    lookTarget: { x: 0.16, y: 1.62, z: 2.2 },
    diveDir: 0,
    kickLeg: 'right',
  });
  rig.root.updateMatrixWorld(true);

  const hScale = Math.min(1.1, Math.max(0.92, profile.height / 1.8));
  const targetY = 1.49 * hScale;
  camera.fov = 27;
  camera.updateProjectionMatrix();
  camera.position.set(0.08, targetY + 0.09, 1.92);
  camera.lookAt(0, targetY + 0.02, 0);

  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  portraitCache.set(key, dataUrl);
  return dataUrl;
}

export interface LiveShowcaseHandle {
  updatePlayer: (profile: PlayerProfile, kit: KitPalette) => void;
  dispose: () => void;
}

/**
 * Mounts a single interactive, gently rotating 3D showcase canvas for the selected player card.
 */
export function mountLivePlayerShowcase(
  container: HTMLElement,
  initialProfile: PlayerProfile,
  initialKit: KitPalette,
): LiveShowcaseHandle | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }

  const width = Math.max(220, container.clientWidth || 300);
  const height = Math.max(260, container.clientHeight || 340);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  createPortraitLighting(scene);

  // Subtle glowing plinth disc beneath player
  const plinthGeo = new THREE.RingGeometry(0.32, 0.56, 36);
  plinthGeo.rotateX(-Math.PI / 2);
  const plinthMat = new THREE.MeshBasicMaterial({
    color: 0x2ef296,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.01;
  scene.add(plinth);

  const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 20);
  const rig = new PlayerRig({
    profile: { ...initialProfile },
    side: 'home',
    primaryColor: initialKit.primaryColor,
    secondaryColor: initialKit.secondaryColor,
    gkColor: initialKit.gkColor,
    castShadow: false,
  });
  scene.add(rig.root);

  let currentProfile = initialProfile;
  let rafId = 0;
  let disposed = false;
  let t = 0;
  let lastNow = performance.now();

  // Gentle mouse drag rotation support
  let dragging = false;
  let lastX = 0;
  let userYaw = -0.18;

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    container.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    userYaw += (e.clientX - lastX) * 0.012;
    lastX = e.clientX;
  };
  const onPointerUp = () => {
    dragging = false;
  };

  container.addEventListener('pointerdown', onPointerDown);
  container.addEventListener('pointermove', onPointerMove);
  container.addEventListener('pointerup', onPointerUp);
  container.addEventListener('pointercancel', onPointerUp);

  const onResize = () => {
    if (disposed) return;
    const nw = Math.max(200, container.clientWidth || 300);
    const nh = Math.max(240, container.clientHeight || 340);
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  };
  window.addEventListener('resize', onResize);

  const loop = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    t += dt;

    if (!dragging) {
      userYaw = -0.16 + Math.sin(t * 0.72) * 0.34;
    }
    rig.root.rotation.y = userYaw;

    rig.update({
      dt,
      elapsed: t,
      speed: 0,
      maxSpeed: 8,
      turnRate: 0,
      decelerating: false,
      stamina: 1,
      state: 'idle',
      stateTime: t,
      pointingForPass: false,
      impactGrimace: 0,
      lookTarget: { x: 0, y: 1.62, z: 3.0 },
      diveDir: 0,
      kickLeg: 'right',
    });

    const hScale = Math.min(1.1, Math.max(0.92, currentProfile.height / 1.8));
    const focusY = 1.48 * hScale;
    camera.position.set(0.06, focusY + 0.08, 2.02);
    camera.lookAt(0, focusY - 0.02, 0);

    renderer.render(scene, camera);
  };
  loop();

  return {
    updatePlayer(nextProfile, nextKit) {
      currentProfile = nextProfile;
      rig.setKit({ ...nextProfile }, nextKit.primaryColor, nextKit.secondaryColor, nextKit.gkColor);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
      plinthGeo.dispose();
      plinthMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
