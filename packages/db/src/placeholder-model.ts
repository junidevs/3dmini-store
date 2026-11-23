import { Document, NodeIO } from '@gltf-transform/core';

/**
 * Procedural placeholder miniature (seed only, is_placeholder = true): a round base, tapered
 * body, shoulders, head and a prop (spear, staff or blade, chosen by seed). Real-world units:
 * metres, +Y up, front towards +Z, origin at the centre of the base underside - the same
 * conventions expected from uploaded models (docs/design/3d-assets.md).
 */

interface MeshData {
  positions: number[];
  normals: number[];
  indices: number[];
}

function cylinder(
  radiusBottom: number,
  radiusTop: number,
  height: number,
  y0: number,
  segments = 32,
  x0 = 0,
  z0 = 0,
): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const slope = (radiusBottom - radiusTop) / height;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const cx = Math.cos(a);
    const sz = Math.sin(a);
    const len = Math.hypot(1, slope);
    for (const [r, y] of [
      [radiusBottom, y0],
      [radiusTop, y0 + height],
    ] as const) {
      positions.push(x0 + cx * r, y, z0 + sz * r);
      normals.push(cx / len, slope / len, sz / len);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  // caps
  for (const [r, y, ny] of [
    [radiusBottom, y0, -1],
    [radiusTop, y0 + height, 1],
  ] as const) {
    const center = positions.length / 3;
    positions.push(x0, y, z0);
    normals.push(0, ny, 0);
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      positions.push(x0 + Math.cos(a) * r, y, z0 + Math.sin(a) * r);
      normals.push(0, ny, 0);
    }
    for (let i = 0; i < segments; i++) {
      if (ny > 0) indices.push(center, center + i + 2, center + i + 1);
      else indices.push(center, center + i + 1, center + i + 2);
    }
  }
  return { positions, normals, indices };
}

function sphere(
  radius: number,
  cx: number,
  cy: number,
  cz: number,
  rings = 16,
  segments = 24,
): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * Math.PI;
    for (let s = 0; s <= segments; s++) {
      const theta = (s / segments) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      positions.push(cx + nx * radius, cy + ny * radius, cz + nz * radius);
      normals.push(nx, ny, nz);
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * (segments + 1) + s;
      const b = a + segments + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return { positions, normals, indices };
}

function merge(...parts: MeshData[]): MeshData {
  const out: MeshData = { positions: [], normals: [], indices: [] };
  for (const part of parts) {
    const offset = out.positions.length / 3;
    out.positions.push(...part.positions);
    out.normals.push(...part.normals);
    out.indices.push(...part.indices.map((i) => i + offset));
  }
  return out;
}

function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

const hex = (color: string): [number, number, number, number] => {
  const n = Number.parseInt(color.slice(1), 16);
  // glTF base colour factors are linear; convert from sRGB.
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255), 1];
};

export interface PlaceholderModelOptions {
  seed: string;
  /** Figure height in millimetres (the smallest scale of the product). */
  heightMm: number;
  /** Main paint colour of the "painted" preset. */
  color: string;
}

/** Returns a binary glTF 2.0 (GLB) placeholder figure. */
export async function createPlaceholderGlb(options: PlaceholderModelOptions): Promise<Uint8Array> {
  const prop = hash(options.seed) % 3;
  // Unit figure 1.0 high, scaled to real size at the end.
  const base = cylinder(0.36, 0.34, 0.07, 0, 48);
  const legs = cylinder(0.2, 0.18, 0.32, 0.07);
  const torso = cylinder(0.17, 0.22, 0.3, 0.39);
  const shoulders = merge(sphere(0.08, -0.22, 0.66, 0), sphere(0.08, 0.22, 0.66, 0));
  const head = sphere(0.11, 0, 0.82, 0.01);
  const propMesh =
    prop === 0
      ? merge(
          cylinder(0.018, 0.018, 0.95, 0.07, 12, 0.3, 0.05),
          cylinder(0.04, 0.0, 0.1, 1.02, 12, 0.3, 0.05),
        )
      : prop === 1
        ? merge(cylinder(0.025, 0.02, 0.9, 0.07, 12, -0.3, 0.04), sphere(0.06, -0.3, 1.0, 0.04))
        : merge(
            cylinder(0.02, 0.012, 0.45, 0.42, 12, 0.28, 0.18),
            cylinder(0.06, 0.06, 0.02, 0.42, 16, 0.28, 0.18),
          );

  const doc = new Document();
  const buffer = doc.createBuffer();
  const scale = options.heightMm / 1000;
  const material = (name: string, color: string, roughness: number, metallic = 0) =>
    doc
      .createMaterial(name)
      .setBaseColorFactor(hex(color))
      .setRoughnessFactor(roughness)
      .setMetallicFactor(metallic);
  const primitive = (data: MeshData, mat: ReturnType<typeof material>) => {
    const pos = new Float32Array(data.positions.map((v) => v * scale));
    return doc
      .createPrimitive()
      .setAttribute(
        'POSITION',
        doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer),
      )
      .setAttribute(
        'NORMAL',
        doc
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array(data.normals))
          .setBuffer(buffer),
      )
      .setIndices(
        doc
          .createAccessor()
          .setType('SCALAR')
          .setArray(new Uint32Array(data.indices))
          .setBuffer(buffer),
      )
      .setMaterial(mat);
  };
  const mesh = doc
    .createMesh('placeholder-figure')
    .addPrimitive(primitive(base, material('base', '#3A3835', 0.8)))
    .addPrimitive(primitive(merge(legs, torso, shoulders), material('paint', options.color, 0.55)))
    .addPrimitive(primitive(head, material('skin', '#C99A7A', 0.6)))
    .addPrimitive(primitive(propMesh, material('metal', '#9AA0A6', 0.35, 0.8)));
  const node = doc.createNode('placeholder-figure').setMesh(mesh);
  doc.createScene('scene').addChild(node);
  doc.getRoot().setDefaultScene(doc.getRoot().listScenes()[0] ?? null);
  return new NodeIO().writeBinary(doc);
}
