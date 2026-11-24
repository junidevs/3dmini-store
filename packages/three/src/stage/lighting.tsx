'use client';
/* eslint-disable react-hooks/immutability -- three.js scene objects, uniforms and lights are
   mutated imperatively by design (per frame); they are not React state. */

import type { LightingRig, ResolvedAtmosphere } from '@3dmini/contracts';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { PMREMGenerator, type PointLight } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface RigSpec {
  hemi: [sky: string, ground: string, intensity: number];
  lights: { color: string; intensity: number; position: [number, number, number] }[];
  /** Image-based light from the procedural studio room (no HDR download, no CDN). */
  env: number;
  torch?: boolean;
}

/** Light rigs of the Lighting Studio bar; `category` comes from the atmosphere preset. */
export function rigSpec(rig: LightingRig, atmosphere: ResolvedAtmosphere): RigSpec {
  const a = atmosphere.rig;
  switch (rig) {
    case 'studio':
      return {
        hemi: ['#ffffff', '#3a3835', 1],
        lights: [
          { color: '#ffffff', intensity: 2.4, position: [2, 4, 3] },
          { color: '#ffffff', intensity: 0.8, position: [-3, 2, 2] },
          { color: '#ffffff', intensity: 1.2, position: [0, 3, -3] },
        ],
        env: 0.9,
      };
    case 'rim':
      return {
        hemi: ['#ffffff', '#000000', 0.12],
        lights: [
          { color: '#ffffff', intensity: 0.45, position: [2, 2, 3] },
          { color: '#ffffff', intensity: 5.2, position: [-3, 2, -2.5] },
          { color: '#9fc3ff', intensity: 3.6, position: [3, 1.5, -2.5] },
        ],
        env: 0.12,
      };
    case 'torch':
      return {
        hemi: ['#ffb27a', '#120a06', 0.22],
        lights: [{ color: '#ff9a4a', intensity: 1.4, position: [-2.5, 2, -2.5] }],
        env: 0.12,
        torch: true,
      };
    case 'moon':
      return {
        hemi: ['#9fb6d9', '#0b0f18', 0.35],
        lights: [
          { color: '#c9dcff', intensity: 2.2, position: [-1.5, 4, -2] },
          { color: '#86a8d8', intensity: 2.6, position: [2.5, 1.5, -2.5] },
          { color: '#c9dcff', intensity: 0.35, position: [1.5, 1, 3] },
        ],
        env: 0.2,
      };
    case 'category':
      return {
        hemi: [a.ambient, '#000000', a.ambientIntensity],
        lights: [
          { color: a.key, intensity: a.keyIntensity, position: [2.5, 4, 3] },
          { color: a.rim, intensity: a.rimIntensity, position: [-2.5, 2, -3] },
          { color: a.rim, intensity: a.rimIntensity * 0.45, position: [2.8, 1.4, -2.4] },
        ],
        env: 0.35,
      };
  }
}

/** Procedural studio room as environment map: PBR metals from Meshy stay readable. */
function StudioEnvironment({ intensity }: { intensity: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    scene.environment = env;
    invalidate();
    return () => {
      scene.environment = null;
      env.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, invalidate]);
  useEffect(() => {
    scene.environmentIntensity = intensity;
    invalidate();
  }, [scene, intensity, invalidate]);
  return null;
}

function Torch({ animate }: { animate: boolean }) {
  const light = useRef<PointLight>(null);
  // Organic flicker: two incommensurate sines + a slow drift (only while the stage animates).
  useFrame(({ clock }) => {
    if (!animate || !light.current) return;
    const t = clock.elapsedTime;
    light.current.intensity =
      5.2 + Math.sin(t * 7.3) * 0.5 + Math.sin(t * 12.9 + 1.3) * 0.35 + Math.sin(t * 1.1) * 0.6;
  });
  return (
    <pointLight
      ref={light}
      color="#ff9a4a"
      intensity={5.2}
      distance={4}
      decay={2}
      position={[0.9, 0.55, 0.9]}
    />
  );
}

export function Lights({
  rig,
  atmosphere,
  animate,
}: {
  rig: LightingRig;
  atmosphere: ResolvedAtmosphere;
  animate: boolean;
}) {
  const spec = rigSpec(rig, atmosphere);
  return (
    <>
      <StudioEnvironment intensity={spec.env} />
      <hemisphereLight args={spec.hemi} />
      {spec.lights.map((l) => (
        <directionalLight
          key={String(l.position)}
          color={l.color}
          intensity={l.intensity}
          position={l.position}
        />
      ))}
      {spec.torch ? <Torch animate={animate} /> : null}
    </>
  );
}
