import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { S3Storage } from './s3.js';

/** S3 adapter against an S3-compatible emulator (Adobe S3Mock), the same API R2 speaks. */
describe('S3Storage (S3Mock)', () => {
  let container: StartedTestContainer;
  let storage: S3Storage;

  beforeAll(async () => {
    container = await new GenericContainer('adobe/s3mock:5.2.3')
      .withEnvironment({ COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS: 'media' })
      .withExposedPorts(9090)
      .withWaitStrategy(Wait.forHttp('/favicon.ico', 9090).forStatusCodeMatching(() => true))
      .start();
    storage = new S3Storage({
      endpoint: `http://${container.getHost()}:${String(container.getMappedPort(9090))}`,
      bucket: 'media',
      accessKeyId: 'test',
      secretAccessKey: 'test',
      region: 'us-east-1',
    });
  });
  afterAll(async () => {
    await container.stop();
  });

  it('puts, reads, streams and deletes objects', async () => {
    const body = Buffer.from('glTF-binary-content');
    await storage.put('products/p/m.glb', body);
    expect((await storage.read('products/p/m.glb'))?.equals(body)).toBe(true);
    const opened = await storage.open('products/p/m.glb');
    expect(opened?.size).toBe(body.length);
    const chunks: Buffer[] = [];
    for await (const c of opened?.stream ?? []) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).equals(body)).toBe(true);
    await storage.remove('products/p/m.glb');
    expect(await storage.read('products/p/m.glb')).toBeNull();
    expect(await storage.open('products/p/m.glb')).toBeNull();
  });

  it('answers the readiness probe and validates keys before any request', async () => {
    expect(await storage.ping()).toBe(true);
    await expect(storage.put('../escape.glb', Buffer.from('x'))).rejects.toThrow(
      'invalid storage key',
    );
  });
});
