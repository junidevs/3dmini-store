'use client';

import { Bounds, OrbitControls, useGLTF } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Component, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  CanvasTexture,
  type Group,
  type Material,
  type Mesh,
  MeshMatcapMaterial,
  type Object3D,
  SRGBColorSpace,
} from 'three';
import { type Tier, detectTier, dprForTier, scaleRatioLabel } from './tier.js';

export interface ViewerLabels {
  show3d: string;
  loading: string;
  error: string;
  raw: string;
  painted: string;
  rotateLeft: string;
  rotateRight: string;
  zoomIn: string;
  zoomOut: string;
  reset: string;
  height: string;
  quality: string;
  description: string;
}

export interface ModelViewerProps {
  src: string;
  posterUrl?: string | null | undefined;
  posterAlt: string;
  /** Available scales of the product in millimetres (for the scale comparison). */
  scalesMm: number[];
  labels: ViewerLabels;
  /** Admin preview loads immediately; the storefront waits for a click (poster is the LCP). */
  autoLoad?: boolean;
  className?: string;
}

const CRASH_KEY = '3dmini-viewer-mounting';
const TIER_KEY = '3dmini-viewer-tier';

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

function Model({
  src,
  preset,
  rotation,
}: {
  src: string;
  preset: 'raw' | 'painted';
  rotation: number;
}) {
  // Meshopt (EXT_meshopt_compression, the recommended `gltf-transform optimize` output) is
  // decoded by the bundled three-stdlib decoder (WASM, needs 'wasm-unsafe-eval'). Draco stays off:
  // drei would fetch its decoder from a CDN, which the CSP forbids.
  const gltf = useGLTF(src, false, true) as unknown as { scene: Object3D };
  const matcap = useMemo(() => createMatcap(), []);
  const scene = useMemo(() => {
    const clone = gltf.scene.clone(true);
    if (preset === 'raw') {
      const material = new MeshMatcapMaterial({ matcap });
      clone.traverse((obj: Object3D) => {
        const mesh = obj as Mesh;
        if ((mesh as { isMesh?: boolean }).isMesh) mesh.material = material;
      });
    }
    return clone;
  }, [gltf.scene, preset, matcap]);
  const invalidate = useThree((s) => s.invalidate);
  const group = useRef<Group>(null);
  useEffect(() => {
    if (group.current) group.current.rotation.y = rotation;
    invalidate();
  }, [rotation, invalidate]);
  useEffect(
    () => () => {
      matcap.dispose();
      scene.traverse((obj: Object3D) => {
        const mesh = obj as Mesh;
        if ((mesh as { isMesh?: boolean }).isMesh && preset === 'raw')
          (mesh.material as Material).dispose();
      });
    },
    [scene, matcap, preset],
  );
  return (
    <group ref={group}>
      <primitive object={scene} />
    </group>
  );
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

interface ControlsHandle {
  object: { position: { multiplyScalar: (n: number) => void } };
  update: () => void;
  reset: () => void;
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="bg-surface/90 border-line text-ink hover:bg-tile rounded-pill inline-flex h-9 w-9 items-center justify-center border text-sm backdrop-blur"
    >
      {children}
    </button>
  );
}

/**
 * Product 3D viewer (S2): poster first, then the model on demand; "raw resin" matcap vs
 * "painted" materials; keyboard-accessible controls; scale comparison; context-loss and crash
 * guards fall back to the poster. One Canvas, frameloop="demand", DPR clamped per tier.
 */
export function ModelViewer({
  src,
  posterUrl,
  posterAlt,
  scalesMm,
  labels,
  autoLoad = false,
  className,
}: ModelViewerProps) {
  // Rendered client-only (next/dynamic with ssr: false), so the tier can be read on mount.
  const [tier, setTier] = useState<Tier | null>(() =>
    typeof window === 'undefined' ? null : readTier(),
  );
  const [active, setActive] = useState(autoLoad);
  const [failed, setFailed] = useState(false);
  const [preset, setPreset] = useState<'raw' | 'painted'>('painted');
  const [rotation, setRotation] = useState(0);
  const [scale, setScale] = useState(scalesMm[0] ?? 32);
  const controls = useRef<ControlsHandle | null>(null);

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

  const poster = posterUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- poster is the LCP element
    <img src={posterUrl} alt={posterAlt} className="h-full w-full object-cover" />
  ) : (
    <div className="text-ink-muted flex h-full items-center justify-center text-sm">
      {posterAlt}
    </div>
  );

  const canRender = tier !== null && tier > 0 && active && !failed;

  return (
    <figure
      className={`bg-tile relative overflow-hidden rounded-lg ${className ?? ''}`}
      aria-label={labels.description}
    >
      <div className="aspect-[4/5] w-full">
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
                frameloop="demand"
                dpr={dprForTier(tier)}
                camera={{ fov: 32, position: [0.6, 0.4, 1.2] }}
                gl={{ antialias: tier >= 3, powerPreference: 'low-power' }}
                onCreated={({ gl }) => {
                  gl.domElement.addEventListener('webglcontextlost', (event) => {
                    event.preventDefault();
                    setFailed(true);
                  });
                }}
                aria-hidden
              >
                <hemisphereLight args={['#ffffff', '#3a3835', 1.1]} />
                <directionalLight position={[2, 4, 3]} intensity={1.6} />
                <directionalLight position={[-3, 2, -2]} intensity={0.5} />
                <Bounds fit clip observe margin={1.25}>
                  <Model src={src} preset={preset} rotation={rotation} />
                </Bounds>
                <OrbitControls
                  ref={controls as never}
                  makeDefault
                  enableDamping
                  dampingFactor={0.12}
                  enablePan={false}
                />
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
      </div>

      {canRender ? (
        <div className="absolute top-3 right-3 left-3 flex flex-wrap items-start justify-between gap-2">
          <div
            className="bg-surface/90 border-line rounded-pill flex border p-0.5 text-xs backdrop-blur"
            role="group"
          >
            {(['painted', 'raw'] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={preset === p}
                onClick={() => {
                  setPreset(p);
                }}
                className={`rounded-pill px-3 py-1.5 ${preset === p ? 'bg-accent text-accent-ink' : 'text-ink-muted'}`}
              >
                {p === 'raw' ? labels.raw : labels.painted}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <IconButton
              label={labels.rotateLeft}
              onClick={() => {
                setRotation((r) => r - Math.PI / 8);
              }}
            >
              ⟲
            </IconButton>
            <IconButton
              label={labels.rotateRight}
              onClick={() => {
                setRotation((r) => r + Math.PI / 8);
              }}
            >
              ⟳
            </IconButton>
            <IconButton
              label={labels.zoomIn}
              onClick={() => {
                controls.current?.object.position.multiplyScalar(0.85);
                controls.current?.update();
              }}
            >
              +
            </IconButton>
            <IconButton
              label={labels.zoomOut}
              onClick={() => {
                controls.current?.object.position.multiplyScalar(1.15);
                controls.current?.update();
              }}
            >
              −
            </IconButton>
            <IconButton
              label={labels.reset}
              onClick={() => {
                setRotation(0);
                controls.current?.reset();
              }}
            >
              ⌂
            </IconButton>
          </div>
        </div>
      ) : null}

      {scalesMm.length > 0 ? (
        <figcaption className="border-line flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-xs">
          <div className="flex items-center gap-1.5" role="group" aria-label={labels.height}>
            {scalesMm.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scale === s}
                onClick={() => {
                  setScale(s);
                }}
                className={`tabular rounded-pill border px-2.5 py-1 font-mono ${scale === s ? 'border-ink text-ink' : 'border-line text-ink-muted'}`}
              >
                {s} mm
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <svg width="96" height="14" viewBox="0 0 96 14" aria-hidden className="text-ink-muted">
              <line x1="0" y1="7" x2="96" y2="7" stroke="currentColor" />
              {Array.from({ length: 11 }, (_, i) => (
                <line
                  key={i}
                  x1={i * 9.6}
                  x2={i * 9.6}
                  y1={i % 5 === 0 ? 0 : 4}
                  y2="14"
                  stroke="currentColor"
                />
              ))}
            </svg>
            <span className="tabular text-ink-muted font-mono">
              {labels.height}: {scale} mm · {scaleRatioLabel(scale)}
            </span>
            {tier !== null && tier > 0 ? (
              <label className="text-ink-muted flex items-center gap-1">
                <span className="sr-only">{labels.quality}</span>
                <select
                  value={String(tier)}
                  onChange={(e) => {
                    const next = Number(e.target.value) as Tier;
                    sessionSet(TIER_KEY, String(next));
                    setTier(next);
                  }}
                  className="bg-transparent"
                  aria-label={labels.quality}
                >
                  <option value="2">SD</option>
                  <option value="3">HD</option>
                </select>
              </label>
            ) : null}
          </div>
        </figcaption>
      ) : null}
    </figure>
  );
}

export default ModelViewer;
