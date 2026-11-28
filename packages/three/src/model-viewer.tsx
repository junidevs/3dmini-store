'use client';
/* eslint-disable react-hooks/immutability -- three.js meshes, cameras and controls are mutated
   imperatively by design; they are not React state. */

import {
  ATMOSPHERE_PRESETS,
  type LightingRig,
  type ResolvedAtmosphere,
  resolveAtmosphere,
} from '@3dmini/contracts';
import { ContactShadows, OrbitControls, PerformanceMonitor, useGLTF } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import {
  Component,
  type KeyboardEvent,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Box3,
  CanvasTexture,
  Color,
  Group,
  type Material,
  type Mesh,
  MeshBasicMaterial,
  MeshMatcapMaterial,
  type Object3D,
  type PerspectiveCamera,
  SRGBColorSpace,
  Vector2,
} from 'three';
import { NoisePlane, ParticleField } from './stage/effects.js';
import { Lights } from './stage/lighting.js';
import { type Framing, frame, normalise } from './stage/normalize.js';
import { type Tier, detectTier, dprForTier, scaleRatioLabel } from './tier.js';

export interface ViewerLabels {
  show3d: string;
  loading: string;
  error: string;
  rotateLeft: string;
  rotateRight: string;
  zoomIn: string;
  zoomOut: string;
  reset: string;
  height: string;
  quality: string;
  description: string;
  /** Lighting Studio bar (optional: older callers get Polish defaults). */
  lighting?: string;
  lightCategory?: string;
  lightStudio?: string;
  lightRim?: string;
  lightTorch?: string;
  lightMoon?: string;
  material?: string;
  materialPbr?: string;
  materialClay?: string;
  materialWire?: string;
  turntable?: string;
  focus?: string;
  keyboardHint?: string;
}

const DEFAULT_LABELS: Required<
  Pick<
    ViewerLabels,
    | 'lighting'
    | 'lightCategory'
    | 'lightStudio'
    | 'lightRim'
    | 'lightTorch'
    | 'lightMoon'
    | 'material'
    | 'materialPbr'
    | 'materialClay'
    | 'materialWire'
    | 'turntable'
    | 'focus'
    | 'keyboardHint'
  >
> = {
  lighting: 'Światło',
  lightCategory: 'Atmosfera kategorii',
  lightStudio: 'Studio neutralne',
  lightRim: 'Dramatyczny kontur',
  lightTorch: 'Pochodnia',
  lightMoon: 'Światło księżyca',
  material: 'Materiał',
  materialPbr: 'Oryginał',
  materialClay: 'Surowa żywica',
  materialWire: 'Siatka',
  turntable: 'Obracaj automatycznie',
  focus: 'Tryb skupienia (bez efektów tła)',
  keyboardHint: 'Strzałki obracają model, + i - przybliżają, 0 przywraca widok.',
};

export interface ModelViewerProps {
  /** Optimised desktop variant (ADR-0031). */
  src: string;
  /** Phone / SD variant (lower triangle and texture budget); falls back to `src`. */
  lowSrc?: string | null | undefined;
  posterUrl?: string | null | undefined;
  posterAlt: string;
  /** Available scales of the product in millimetres (for the scale comparison). */
  scalesMm: number[];
  labels: ViewerLabels;
  /** Admin preview loads immediately; the storefront waits for a click (poster is the LCP). */
  autoLoad?: boolean;
  className?: string;
  /** Resolved atmosphere of the product (light rig + backdrop); neutral studio by default. */
  atmosphere?: ResolvedAtmosphere;
}

type MaterialMode = 'pbr' | 'clay' | 'wire';

const CRASH_KEY = '3dmini-viewer-mounting';
const TIER_KEY = '3dmini-viewer-tier';
/** Self-hosted Draco decoder (public/draco in both apps); the CSP forbids CDNs. */
const DRACO_PATH = '/draco/';
const FOV = 30;
const ANIMATED_FPS = 30;
/** FPS bounds for the 30 fps ticker: below 24 on average = the device cannot keep up. */
const PERF_BOUNDS = (): [number, number] => [24, 50];

/*
 * Model cache release (no leak across product pages in one session): drei caches every loaded
 * GLB forever. A per-URL ref count clears the cache entry once no viewer uses it; the deferred
 * check survives React StrictMode's synchronous unmount/remount in development.
 */
const modelUsers = new Map<string, number>();
function retainModel(src: string): () => void {
  modelUsers.set(src, (modelUsers.get(src) ?? 0) + 1);
  return () => {
    modelUsers.set(src, (modelUsers.get(src) ?? 1) - 1);
    window.setTimeout(() => {
      if ((modelUsers.get(src) ?? 0) > 0) return;
      modelUsers.delete(src);
      useGLTF.clear(src);
    }, 0);
  };
}
const LIGHT_RIGS: LightingRig[] = ['category', 'studio', 'rim', 'torch', 'moon'];
const NEUTRAL = resolveAtmosphere({ categoryPreset: null, product: null, dominantColor: null });

function sessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function sessionSet(key: string, value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    /* storage may be blocked - the viewer still works */
  }
}

function readTier(): Tier {
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
    deviceMemory?: number;
  };
  const webgl2 = (() => {
    try {
      return Boolean(document.createElement('canvas').getContext('webgl2'));
    } catch {
      return false;
    }
  })();
  const remembered = sessionGet(TIER_KEY);
  return detectTier({
    webgl2,
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    isIOS: /iPad|iPhone|iPod/.test(nav.userAgent),
    screenWidth: window.screen.width,
    crashedBefore: sessionGet(CRASH_KEY) === '1',
    remembered: remembered === '2' || remembered === '3' ? (Number(remembered) as Tier) : undefined,
  });
}

/**
 * Continuous animation (backdrop particles, torch flicker) only on desktop-class devices:
 * top tier, fine pointer, wide screen and no reduced-motion preference (ADR-0029).
 */
function canAnimate(tier: Tier): boolean {
  return (
    tier >= 3 &&
    window.matchMedia('(pointer: fine) and (min-width: 1024px)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Neutral grey matcap generated on the client: shows sculpt detail without lights ("raw resin"). */
function createMatcap(): CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(
      size * 0.38,
      size * 0.32,
      size * 0.05,
      size / 2,
      size / 2,
      size / 2,
    );
    g.addColorStop(0, '#f4f2ee');
    g.addColorStop(0.45, '#a9a6a0');
    g.addColorStop(0.85, '#4b4945');
    g.addColorStop(1, '#2a2927');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const isMesh = (o: Object3D): o is Mesh => (o as { isMesh?: boolean }).isMesh === true;

/** Loads, normalises (centre, unit size, on the floor) and re-materials the model. */
function StageModel({
  src,
  mode,
  wireColor,
  onFramed,
}: {
  src: string;
  mode: MaterialMode;
  wireColor: string;
  onFramed: (size: [number, number, number]) => void;
}) {
  const gltf = useGLTF(src, DRACO_PATH, true) as unknown as { scene: Object3D };
  useEffect(() => retainModel(src), [src]);
  const { root, size, originals } = useMemo(() => {
    const clone = gltf.scene.clone(true);
    const box = new Box3().setFromObject(clone);
    const n = normalise({
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    });
    clone.scale.multiplyScalar(n.scale);
    clone.position.set(
      clone.position.x * n.scale + n.offset[0],
      clone.position.y * n.scale + n.offset[1],
      clone.position.z * n.scale + n.offset[2],
    );
    const group = new Group();
    group.add(clone);
    const map = new Map<Mesh, Material | Material[]>();
    clone.traverse((o) => {
      if (isMesh(o)) map.set(o, o.material);
    });
    return { root: group, size: n.size, originals: map };
  }, [gltf.scene]);

  const matcap = useMemo(() => createMatcap(), []);
  const clay = useMemo(() => new MeshMatcapMaterial({ matcap }), [matcap]);
  const wire = useMemo(
    () =>
      new MeshBasicMaterial({
        wireframe: true,
        color: new Color(wireColor),
        transparent: true,
        opacity: 0.55,
      }),
    [wireColor],
  );
  const invalidate = useThree((s) => s.invalidate);
  // Latest callback in a ref: the framing must be reported once per loaded model, never per
  // parent render (an unstable callback here re-rendered the page in a loop and reset the
  // camera on every cycle, freezing the orbit).
  const framed = useRef(onFramed);
  useEffect(() => {
    framed.current = onFramed;
  });

  useEffect(() => {
    for (const [mesh, original] of originals)
      mesh.material = mode === 'pbr' ? original : mode === 'clay' ? clay : wire;
    invalidate();
  }, [mode, originals, clay, wire, invalidate]);

  useEffect(() => {
    framed.current(size);
  }, [size]);

  useEffect(
    () => () => {
      matcap.dispose();
      clay.dispose();
      wire.dispose();
    },
    [matcap, clay, wire],
  );
  return <primitive object={root} />;
}

interface ControlsHandle {
  target: { set: (x: number, y: number, z: number) => void; x: number; y: number; z: number };
  object: PerspectiveCamera;
  minDistance: number;
  maxDistance: number;
  update: () => void;
  reset: () => void;
  saveState: () => void;
  getAzimuthalAngle: () => number;
  setAzimuthalAngle: (angle: number) => void;
}

/** Puts the camera on the framing of the loaded model and stores it as the "reset" view. */
function CameraRig({
  framing,
  controls,
}: {
  framing: Framing | null;
  controls: React.RefObject<ControlsHandle | null>;
}) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const c = controls.current;
    if (!framing || !c) return;
    camera.position.set(...framing.position);
    c.target.set(...framing.target);
    c.minDistance = framing.minDistance;
    c.maxDistance = framing.maxDistance;
    c.update();
    c.saveState();
    invalidate();
  }, [framing, camera, controls, invalidate]);
  return null;
}

/** Drives `frameloop="demand"` at a capped rate while something animates (30 fps). */
function FrameTicker({ active }: { active: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      invalidate();
    }, 1000 / ANIMATED_FPS);
    return () => {
      window.clearInterval(timer);
    };
  }, [active, invalidate]);
  return null;
}

function Backdrop({
  atmosphere,
  pointer,
}: {
  atmosphere: ResolvedAtmosphere;
  pointer: React.RefObject<Vector2>;
}) {
  const b = atmosphere.backdrop;
  const preset = ATMOSPHERE_PRESETS[atmosphere.preset];
  if (b.kind === 'embers')
    return (
      <>
        <NoisePlane
          mode="heat"
          colorA={atmosphere.glow}
          colorB={atmosphere.glowAlt}
          opacity={0.22}
          position={[0, 0.75, -1.6]}
          size={[4.5, 2.6]}
        />
        <ParticleField
          mode="embers"
          count={b.count}
          rise={b.rise}
          colorA="#ffd08a"
          colorB={preset.rig.rim}
          opacity={0.85}
          pointer={pointer}
        />
      </>
    );
  if (b.kind === 'dust')
    return (
      <ParticleField
        mode="dust"
        count={b.count}
        colorA="#e8f0ff"
        colorB={atmosphere.glow}
        opacity={0.5}
        pointer={pointer}
      />
    );
  if (b.kind === 'mist')
    return (
      <>
        <NoisePlane
          mode="mist"
          colorA="#c9d6e3"
          colorB={atmosphere.glowAlt}
          opacity={0.32}
          position={[0, 0.3, -1]}
          size={[5, 0.9]}
        />
        <NoisePlane
          mode="mist"
          colorA="#c9d6e3"
          colorB={atmosphere.glowAlt}
          opacity={0.16}
          position={[0, 0.12, 0.6]}
          size={[4, 0.4]}
        />
      </>
    );
  return null;
}

class ViewerBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const barButton =
  'text-ink-muted hover:text-ink inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-pill px-2 text-xs transition-colors aria-pressed:bg-ink aria-pressed:text-bg';

function Icon({ d }: { d: string }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d={d}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
const ICONS = {
  light:
    'M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  turntable: 'M3 12a9 4 0 0 0 18 0M21 12a9 4 0 0 0-14.5-3.2M6.5 8.8 7 6M6.5 8.8 9.3 9.2',
  focus:
    'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  reset: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4',
};

/**
 * Product stage (ADR-0012 tiers, ADR-0029 atmosphere): poster first, then the model on demand,
 * normalised for any GLB (Meshy AI included); Lighting Studio bar (5 rigs, PBR / raw resin /
 * wireframe, turntable, focus, reset), keyboard controls, scale comparison. One Canvas,
 * frameloop="demand" (30 fps only while animating on desktop), paused off-screen, DPR clamped,
 * context-loss and crash guards fall back to the poster.
 */
export function ModelViewer({
  src: highSrc,
  lowSrc,
  posterUrl,
  posterAlt,
  scalesMm,
  labels: rawLabels,
  autoLoad = false,
  className,
  atmosphere = NEUTRAL,
}: ModelViewerProps) {
  const labels = { ...DEFAULT_LABELS, ...rawLabels };
  // Rendered client-only (next/dynamic with ssr: false), so the tier can be read on mount.
  const [tier, setTier] = useState<Tier | null>(() =>
    typeof window === 'undefined' ? null : readTier(),
  );
  const [animate, setAnimate] = useState(() =>
    typeof window === 'undefined' || tier === null ? false : canAnimate(tier),
  );
  const [active, setActive] = useState(autoLoad);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<MaterialMode>('pbr');
  const [rig, setRig] = useState<LightingRig>('category');
  const [rigOpen, setRigOpen] = useState(false);
  const [turntable, setTurntable] = useState(false);
  const [focus, setFocus] = useState(false);
  const [visible, setVisible] = useState(true);
  const [framing, setFraming] = useState<Framing | null>(null);
  const [scale, setScale] = useState(scalesMm[0] ?? 32);
  const [wireColor, setWireColor] = useState('#888888');
  const [lowDpr, setLowDpr] = useState(false);
  const [desktopClass] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: fine) and (min-width: 1024px)').matches,
  );
  const [hdChosen, setHdChosen] = useState(
    () => typeof window !== 'undefined' && sessionGet(TIER_KEY) === '3',
  );
  const controls = useRef<ControlsHandle | null>(null);
  const figure = useRef<HTMLElement>(null);
  const pointer = useRef(new Vector2());
  const aspect = useRef(0.8);
  const onFramed = useCallback((size: [number, number, number]) => {
    setFraming(frame(size, FOV, aspect.current));
  }, []);

  useEffect(() => {
    if (!active) return;
    sessionSet(CRASH_KEY, '1');
    const timer = window.setTimeout(() => {
      sessionSet(CRASH_KEY, null);
    }, 4000);
    return () => {
      window.clearTimeout(timer);
      sessionSet(CRASH_KEY, null);
    };
  }, [active]);

  // Pause rendering while the stage is scrolled out of view.
  useEffect(() => {
    const el = figure.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => {
      setVisible(entry?.isIntersecting ?? true);
    });
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, []);

  // Wireframe colour follows the page ink (light / dark mode).
  useEffect(() => {
    const el = figure.current;
    if (!el) return;
    const ink = getComputedStyle(el).getPropertyValue('--color-ink').trim();
    if (/^#[0-9a-f]{6}$/i.test(ink)) setWireColor(ink);
  }, [active]);

  const poster = posterUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- poster is the LCP element
    <img src={posterUrl} alt={posterAlt} className="h-full w-full object-cover" />
  ) : (
    <div className="text-ink-muted flex h-full items-center justify-center text-sm">
      {posterAlt}
    </div>
  );

  const canRender = tier !== null && tier > 0 && active && !failed;
  // Phones and SD get the light variant; the full optimised model only on desktop-class
  // devices at HD, or when the visitor explicitly picked HD (ADR-0031).
  const src =
    tier !== null && tier >= 3 && (desktopClass || hdChosen) ? highSrc : (lowSrc ?? highSrc);
  const effects = animate && !focus && atmosphere.backdrop.kind !== 'gradient';
  // The 30 fps ticker runs only when something actually moves (backdrop, torch, turntable);
  // otherwise frames are rendered on demand (orbit input, state changes) only.
  const ticking =
    visible && canRender && (effects || (animate && !focus && rig === 'torch') || turntable);

  const orbit = (delta: number) => {
    const c = controls.current;
    if (!c) return;
    c.setAzimuthalAngle(c.getAzimuthalAngle() + delta);
    c.update();
  };
  const zoom = (k: number) => {
    const c = controls.current;
    if (!c) return;
    const cam = c.object.position;
    const t = c.target;
    const dx = (cam.x - t.x) * k;
    const dy = (cam.y - t.y) * k;
    const dz = (cam.z - t.z) * k;
    const d = Math.hypot(dx, dy, dz);
    if (d < c.minDistance || d > c.maxDistance) return;
    cam.set(t.x + dx, t.y + dy, t.z + dz);
    c.update();
  };
  const onKey = (e: KeyboardEvent) => {
    const actions: Record<string, () => void> = {
      ArrowLeft: () => {
        orbit(-Math.PI / 12);
      },
      ArrowRight: () => {
        orbit(Math.PI / 12);
      },
      '+': () => {
        zoom(0.88);
      },
      '=': () => {
        zoom(0.88);
      },
      '-': () => {
        zoom(1.14);
      },
      '0': () => {
        controls.current?.reset();
      },
    };
    const run = actions[e.key];
    if (run) {
      e.preventDefault();
      run();
    }
  };
  const rigLabel: Record<LightingRig, string> = {
    category: labels.lightCategory,
    studio: labels.lightStudio,
    rim: labels.lightRim,
    torch: labels.lightTorch,
    moon: labels.lightMoon,
  };

  return (
    <figure
      ref={figure}
      className={`atm-stage border-line relative overflow-hidden rounded-lg border ${className ?? ''}`}
      data-focus={focus}
      aria-label={labels.description}
    >
      <div
        className="relative aspect-[4/5] w-full lg:aspect-auto lg:h-[min(78vh,820px)]"
        // Keyboard access to the 3D view; the canvas itself is hidden from assistive tech.
        tabIndex={canRender ? 0 : -1}
        role={canRender ? 'group' : undefined}
        aria-label={canRender ? `${labels.description}. ${labels.keyboardHint}` : undefined}
        onKeyDown={canRender ? onKey : undefined}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          pointer.current.set(
            ((e.clientX - r.left) / r.width - 0.5) * 2,
            -((e.clientY - r.top) / r.height - 0.5) * 2,
          );
        }}
      >
        {canRender ? (
          <ViewerBoundary
            fallback={
              <div className="relative h-full">
                {poster}
                <p className="bg-surface/90 absolute right-3 bottom-3 left-3 rounded-sm p-2 text-xs">
                  {labels.error}
                </p>
              </div>
            }
          >
            <Suspense
              fallback={
                <div className="relative h-full">
                  {poster}
                  <p className="bg-surface/90 rounded-pill absolute bottom-3 left-3 px-3 py-1 text-xs">
                    {labels.loading}
                  </p>
                </div>
              }
            >
              <Canvas
                frameloop={visible ? 'demand' : 'never'}
                dpr={lowDpr ? 1 : dprForTier(tier)}
                camera={{ fov: FOV, position: [0.9, 0.7, 2.4], near: 0.01, far: 50 }}
                gl={{ antialias: tier >= 3, alpha: true, powerPreference: 'low-power' }}
                onCreated={({ gl, size }) => {
                  aspect.current = size.width / Math.max(1, size.height);
                  gl.setClearColor(0x000000, 0);
                  gl.domElement.addEventListener('webglcontextlost', (event) => {
                    event.preventDefault();
                    setFailed(true);
                  });
                }}
                aria-hidden
              >
                {ticking ? (
                  // Measured only while the 30 fps ticker drives frames: on demand the frame
                  // rate reflects user input, not the device. Bounds match the 30 fps cap
                  // (drei's defaults expect 60 and always declined). Degrade ladder: first
                  // the pixel ratio, then the backdrop animation.
                  <PerformanceMonitor
                    bounds={PERF_BOUNDS}
                    onDecline={() => {
                      if (document.visibilityState !== 'visible') return;
                      if (!lowDpr) setLowDpr(true);
                      else setAnimate(false);
                    }}
                  />
                ) : null}
                <Lights rig={rig} atmosphere={atmosphere} animate={ticking} />
                {effects ? <Backdrop atmosphere={atmosphere} pointer={pointer} /> : null}
                <StageModel src={src} mode={mode} wireColor={wireColor} onFramed={onFramed} />
                <ContactShadows
                  position={[0, 0.001, 0]}
                  opacity={0.5}
                  scale={2.4}
                  blur={2.6}
                  far={1}
                  frames={1}
                  resolution={512}
                />
                <OrbitControls
                  ref={controls as never}
                  makeDefault
                  enableDamping
                  dampingFactor={0.1}
                  enablePan={false}
                  minPolarAngle={Math.PI * 0.12}
                  maxPolarAngle={Math.PI * 0.53}
                  autoRotate={turntable}
                  autoRotateSpeed={0.9}
                />
                <CameraRig framing={framing} controls={controls} />
                <FrameTicker active={ticking} />
              </Canvas>
            </Suspense>
          </ViewerBoundary>
        ) : (
          <div className="relative h-full">
            {poster}
            {tier !== null && tier > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setActive(true);
                  setFailed(false);
                }}
                className="bg-accent text-accent-ink rounded-pill shadow-pop absolute bottom-4 left-1/2 -translate-x-1/2 px-5 py-2.5 text-sm font-medium"
              >
                {labels.show3d}
              </button>
            ) : null}
          </div>
        )}
        {canRender ? (
          <div className="absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] flex-wrap items-end gap-2">
            {/* Lighting Studio bar: one quiet strip, never covering the model's centre. */}
            <div
              className="bg-surface/85 border-line rounded-pill relative flex items-center gap-0.5 border p-0.5 backdrop-blur"
              role="toolbar"
              aria-label={labels.lighting}
            >
              <button
                type="button"
                className={barButton}
                aria-expanded={rigOpen}
                aria-haspopup="true"
                title={`${labels.lighting}: ${rigLabel[rig]}`}
                onClick={() => {
                  setRigOpen((o) => !o);
                }}
              >
                <Icon d={ICONS.light} />
                <span className="hidden sm:inline">{rigLabel[rig]}</span>
              </button>
              {rigOpen ? (
                <div
                  className="bg-surface border-line shadow-pop absolute bottom-[calc(100%+6px)] left-0 grid min-w-48 rounded-md border p-1"
                  role="radiogroup"
                  aria-label={labels.lighting}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setRigOpen(false);
                  }}
                >
                  {LIGHT_RIGS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      role="radio"
                      aria-checked={rig === r}
                      className="hover:bg-tile aria-checked:text-ink text-ink-muted rounded-sm px-3 py-2 text-left text-sm aria-checked:font-medium"
                      onClick={() => {
                        setRig(r);
                        setRigOpen(false);
                      }}
                    >
                      {rigLabel[r]}
                    </button>
                  ))}
                </div>
              ) : null}
              <span className="bg-line mx-0.5 h-4 w-px" aria-hidden />
              <div className="flex" role="radiogroup" aria-label={labels.material}>
                {(
                  [
                    ['pbr', labels.materialPbr],
                    ['clay', labels.materialClay],
                    ['wire', labels.materialWire],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    aria-pressed={mode === m}
                    className={barButton}
                    onClick={() => {
                      setMode(m);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="bg-line mx-0.5 h-4 w-px" aria-hidden />
              <button
                type="button"
                className={barButton}
                aria-pressed={turntable}
                aria-label={labels.turntable}
                title={labels.turntable}
                onClick={() => {
                  setTurntable((t) => !t);
                }}
              >
                <Icon d={ICONS.turntable} />
              </button>
              <button
                type="button"
                className={barButton}
                aria-pressed={focus}
                aria-label={labels.focus}
                title={labels.focus}
                onClick={() => {
                  setFocus((f) => !f);
                }}
              >
                <Icon d={ICONS.focus} />
              </button>
              <button
                type="button"
                className={barButton}
                aria-label={labels.reset}
                title={labels.reset}
                onClick={() => {
                  setTurntable(false);
                  controls.current?.reset();
                }}
              >
                <Icon d={ICONS.reset} />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {scalesMm.length > 0 ? (
        <figcaption className="border-line bg-surface/60 flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-xs backdrop-blur">
          <div className="flex items-center gap-1" role="group" aria-label={labels.height}>
            {scalesMm.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scale === s}
                onClick={() => {
                  setScale(s);
                }}
                className="tabular rounded-pill text-ink-muted aria-pressed:text-ink aria-pressed:border-ink border border-transparent px-2.5 py-1 font-mono"
              >
                {s} mm
              </button>
            ))}
          </div>
          <div className="text-ink-muted flex items-center gap-3">
            <svg width="72" height="12" viewBox="0 0 72 12" aria-hidden>
              <line x1="0" y1="6" x2="72" y2="6" stroke="currentColor" />
              {Array.from({ length: 9 }, (_, i) => (
                <line
                  key={i}
                  x1={i * 9}
                  x2={i * 9}
                  y1={i % 4 === 0 ? 0 : 3}
                  y2="12"
                  stroke="currentColor"
                />
              ))}
            </svg>
            <span className="tabular font-mono">
              {scale} mm · {scaleRatioLabel(scale)}
            </span>
            {tier !== null && tier > 0 ? (
              <span className="flex" role="group" aria-label={labels.quality}>
                {([2, 3] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    aria-pressed={tier === q}
                    onClick={() => {
                      sessionSet(TIER_KEY, String(q));
                      setTier(q);
                      setAnimate(canAnimate(q));
                      setLowDpr(false);
                      setHdChosen(q === 3);
                    }}
                    className="rounded-pill aria-pressed:text-ink px-1.5 py-0.5 font-mono"
                  >
                    {q === 2 ? 'SD' : 'HD'}
                  </button>
                ))}
              </span>
            ) : null}
          </div>
        </figcaption>
      ) : null}
    </figure>
  );
}

export default ModelViewer;
