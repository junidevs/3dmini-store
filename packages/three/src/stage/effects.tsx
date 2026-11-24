'use client';
/* eslint-disable react-hooks/immutability -- three.js scene objects, uniforms and lights are
   mutated imperatively by design (per frame); they are not React state. */

import { Billboard } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo } from 'react';
import {
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
} from 'three';

/*
 * Backdrop effects of the atmosphere presets (ADR-0029). Built for cost: every effect is ONE
 * draw call, all motion is computed in the vertex/fragment shader from a single `uTime`
 * uniform (no per-particle JavaScript, no buffer uploads after creation), particles are tiny
 * camera-facing quads and the noise planes use 4-octave value noise. They are mounted only on
 * desktop-class devices without reduced motion; the page CSS glow covers everything else.
 */

const PARTICLE_VERTEX = /* glsl */ `
  attribute vec4 aSeed; // x, z, speed, phase
  uniform float uTime;
  uniform float uRise;
  uniform float uSize;
  uniform float uMode; // 0 = embers (rise), 1 = dust (drift)
  uniform vec2 uPointer;
  varying float vLife;
  varying vec2 vUv;
  varying float vFlicker;
  void main() {
    float t = uTime * aSeed.z;
    float life;
    vec3 p;
    if (uMode < 0.5) {
      life = fract(aSeed.w + t * uRise);
      p = vec3(
        aSeed.x + sin(t * 1.7 + aSeed.w * 31.0) * 0.035 + life * 0.1 * sin(aSeed.w * 12.0),
        -0.05 + life * 1.55,
        aSeed.y
      );
    } else {
      life = fract(aSeed.w + t * 0.035);
      p = vec3(
        aSeed.x + sin(t * 0.37 + aSeed.w * 20.0) * 0.14,
        0.08 + fract(aSeed.w * 7.31 + t * 0.012) * 1.35,
        aSeed.y + cos(t * 0.29 + aSeed.w * 9.0) * 0.1
      );
    }
    // Pointer parallax: deeper particles move more.
    float depth = clamp(-aSeed.y, 0.0, 2.0);
    p.xy += uPointer * 0.045 * (0.4 + depth);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float grow = uMode < 0.5 ? (1.0 - life * 0.65) : 1.0;
    mv.xy += position.xy * uSize * (0.55 + fract(aSeed.w * 13.7) * 0.9) * grow;
    gl_Position = projectionMatrix * mv;
    vLife = life;
    vUv = uv;
    vFlicker = 0.55 + 0.45 * sin(uTime * (5.0 + aSeed.w * 9.0) + aSeed.w * 40.0);
  }
`;

const PARTICLE_FRAGMENT = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uMode;
  varying float vLife;
  varying vec2 vUv;
  varying float vFlicker;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float core = smoothstep(1.0, 0.0, r);
    core *= core;
    float fade = uMode < 0.5
      ? smoothstep(0.0, 0.12, vLife) * smoothstep(1.0, 0.55, vLife)
      : sin(3.14159 * vLife);
    float a = core * fade * uOpacity * (uMode < 0.5 ? vFlicker : 1.0);
    if (a < 0.003) discard;
    gl_FragColor = vec4(mix(uColorA, uColorB, vLife), a);
  }
`;

const NOISE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NOISE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uMode; // 0 = heat haze behind the model, 1 = ground mist
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  void main() {
    if (uMode < 0.5) {
      vec2 q = vec2(vUv.x * 2.4, vUv.y * 1.7 - uTime * 0.045);
      float n = fbm(q + fbm(q * 1.6 + uTime * 0.02));
      float base = smoothstep(1.0, 0.0, length((vUv - vec2(0.5, 0.0)) * vec2(1.35, 1.0)));
      // Soft edges on every side: the plane itself must never be visible.
      float edges = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x)
        * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.08, vUv.y);
      float a = base * edges * (0.3 + 0.7 * n) * uOpacity;
      gl_FragColor = vec4(mix(uColorB, uColorA, clamp(n * base * 1.4, 0.0, 1.0)), a);
    } else {
      vec2 q = vec2(vUv.x * 3.2 + uTime * 0.025, vUv.y * 2.2 - uTime * 0.008);
      float n = fbm(q + fbm(q + uTime * 0.01));
      float band = smoothstep(0.85, 0.0, vUv.y) * smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
      gl_FragColor = vec4(mix(uColorB, uColorA, n), band * n * uOpacity);
    }
  }
`;

function seeded(count: number, mode: 'embers' | 'dust'): Float32Array {
  // Deterministic layout (mulberry32) so the backdrop looks the same on every visit.
  let s = 0x9e3779b9;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // Mostly behind the model; a few embers drift in front for depth.
    const front = mode === 'embers' && rnd() < 0.15;
    seeds[i * 4] = (rnd() - 0.5) * (mode === 'dust' ? 2.6 : 2.0);
    seeds[i * 4 + 1] = front ? 0.35 + rnd() * 0.4 : -0.35 - rnd() * 1.3;
    seeds[i * 4 + 2] = 0.6 + rnd() * 0.8;
    seeds[i * 4 + 3] = rnd();
  }
  return seeds;
}

export function ParticleField({
  mode,
  count,
  rise = 0.08,
  colorA,
  colorB,
  opacity,
  pointer,
}: {
  mode: 'embers' | 'dust';
  count: number;
  rise?: number;
  colorA: string;
  colorB: string;
  opacity: number;
  pointer: RefObject<Vector2>;
}) {
  const { geometry, material } = useMemo(() => {
    const quad = new PlaneGeometry(1, 1);
    const geo = new InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    geo.setAttribute('aSeed', new InstancedBufferAttribute(seeded(count, mode), 4));
    geo.instanceCount = count;
    const mat = new ShaderMaterial({
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uRise: { value: rise },
        uSize: { value: mode === 'embers' ? 0.022 : 0.014 },
        uMode: { value: mode === 'embers' ? 0 : 1 },
        uPointer: { value: new Vector2() },
        uColorA: { value: new Color(colorA) },
        uColorB: { value: new Color(colorB) },
        uOpacity: { value: opacity },
      },
    });
    return { geometry: geo, material: mat };
  }, [mode, count, rise, colorA, colorB, opacity]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame((_, delta) => {
    (material.uniforms.uTime as { value: number }).value += Math.min(delta, 0.1);
    (material.uniforms.uPointer as { value: Vector2 }).value.lerp(pointer.current, 0.08);
  });
  // Bounds change every frame in the shader; frustum culling would hide the whole field.
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-1} />;
}

export function NoisePlane({
  mode,
  colorA,
  colorB,
  opacity,
  position,
  size,
}: {
  mode: 'heat' | 'mist';
  colorA: string;
  colorB: string;
  opacity: number;
  position: [number, number, number];
  size: [number, number];
}) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: NOISE_VERTEX,
        fragmentShader: NOISE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: opacity },
          uMode: { value: mode === 'heat' ? 0 : 1 },
          uColorA: { value: new Color(colorA) },
          uColorB: { value: new Color(colorB) },
        },
      }),
    [mode, colorA, colorB, opacity],
  );
  useEffect(
    () => () => {
      material.dispose();
    },
    [material],
  );
  useFrame((_, delta) => {
    (material.uniforms.uTime as { value: number }).value += Math.min(delta, 0.1);
  });
  // Always faces the camera, so orbiting never reveals the plane at an angle.
  return (
    <Billboard position={position}>
      <mesh material={material} renderOrder={-2}>
        <planeGeometry args={size} />
      </mesh>
    </Billboard>
  );
}
