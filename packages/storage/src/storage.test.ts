import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LocalStorage, contentTypeFor, createStorage, isPublicKey, isValidKey } from './index.js';

describe('storage keys', () => {
  it('accepts generated keys and rejects traversal or odd extensions', () => {
    expect(isValidKey('products/abc-1/def-2.glb')).toBe(true);
    expect(isValidKey('../etc/passwd')).toBe(false);
    expect(isValidKey('products/../x.glb')).toBe(false);
    expect(isValidKey('products/x.exe')).toBe(false);
    expect(isValidKey('Products/x.glb')).toBe(false);
  });

  it('never treats private keys as public', () => {
    expect(isPublicKey('products/a/b.webp')).toBe(true);
    expect(isPublicKey('private/models/a/b.glb')).toBe(false);
  });

  it('maps content types', () => {
    expect(contentTypeFor('a/b.glb')).toBe('model/gltf-binary');
    expect(contentTypeFor('a/b.webp')).toBe('image/webp');
  });
});

describe('LocalStorage', () => {
  const dirs: string[] = [];
  afterAll(async () => {
    for (const d of dirs) await rm(d, { recursive: true, force: true });
  });

  it('round-trips, streams and removes objects', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'storage-'));
    dirs.push(dir);
    const s = new LocalStorage(dir);
    await s.put('products/p/a.json', Buffer.from('{"ok":true}'));
    expect((await s.read('products/p/a.json'))?.toString()).toBe('{"ok":true}');
    const opened = await s.open('products/p/a.json');
    expect(opened?.size).toBe(11);
    opened?.stream.destroy();
    await s.remove('products/p/a.json');
    expect(await s.read('products/p/a.json')).toBeNull();
    expect(await s.open('../x.json')).toBeNull();
    await expect(s.put('../x.json', Buffer.from('x'))).rejects.toThrow('invalid storage key');
    expect(await s.ping()).toBe(true);
  });

  it('factory refuses an incomplete s3 configuration', () => {
    expect(() => createStorage({ STORAGE_DRIVER: 's3', MEDIA_DIR: '.' })).toThrow(/S3_ENDPOINT/);
    expect(createStorage({ STORAGE_DRIVER: 'local', MEDIA_DIR: '.' }).driver).toBe('local');
  });
});
