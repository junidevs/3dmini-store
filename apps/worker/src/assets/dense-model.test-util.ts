import { Document, NodeIO } from '@gltf-transform/core';

/** Dense displaced grid: `n` x `n` quads = 2 n^2 triangles, like a raw Meshy sculpt. */
export async function denseModel(n: number): Promise<Uint8Array> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array((n + 1) * (n + 1) * 3);
  for (let y = 0; y <= n; y++) {
    for (let x = 0; x <= n; x++) {
      const i = (y * (n + 1) + x) * 3;
      positions[i] = x / n - 0.5;
      positions[i + 1] = Math.sin((x / n) * 6) * Math.cos((y / n) * 5) * 0.05;
      positions[i + 2] = y / n - 0.5;
    }
  }
  const indices = new Uint32Array(n * n * 6);
  let k = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const a = y * (n + 1) + x;
      const b = a + 1;
      const c = a + n + 1;
      const d = c + 1;
      indices.set([a, c, b, b, c, d], k);
      k += 6;
    }
  }
  const prim = doc
    .createPrimitive()
    .setAttribute(
      'POSITION',
      doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer),
    )
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer))
    .setMaterial(doc.createMaterial('resin').setBaseColorFactor([0.6, 0.6, 0.6, 1]));
  const mesh = doc.createMesh('sculpt').addPrimitive(prim);
  doc.createScene().addChild(doc.createNode('sculpt').setMesh(mesh));
  return new NodeIO().writeBinary(doc);
}
