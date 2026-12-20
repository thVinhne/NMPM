import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadModules } from '../../src/container.js';

async function writeModule(dir, folder, source) {
  await mkdir(path.join(dir, folder), { recursive: true });
  await writeFile(path.join(dir, folder, 'module.js'), source);
}

describe('loadModules', () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'modules-test-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('build mô-đun phụ thuộc sau mô-đun được phụ thuộc và truyền ctx.services', async () => {
    // Tên "a" đứng trước "z" theo bảng chữ cái, nhưng a phụ thuộc z nên z phải build trước.
    await writeModule(
      dir,
      'a',
      `export const name = 'a';
       export const dependsOn = ['z'];
       export function build(ctx) {
         return { services: { sawZ: ctx.services.z }, router: { tag: 'a' } };
       }`,
    );
    await writeModule(
      dir,
      'z',
      `export const name = 'z';
       export const dependsOn = [];
       export function build() {
         return { services: { id: 'Z' }, router: { tag: 'z' } };
       }`,
    );

    const { services, routers } = await loadModules({ services: {} }, dir);

    expect(services.z).toEqual({ id: 'Z' });
    expect(services.a.sawZ).toEqual({ id: 'Z' });
    expect(routers.map((r) => r.tag)).toEqual(['z', 'a']);
  });

  it('nạp được thư mục truyền bằng đường dẫn tuyệt đối kiểu Windows (C:\\...)', async () => {
    if (process.platform === 'win32') {
      expect(dir).toMatch(/^[A-Za-z]:\\/);
    }
    expect(path.isAbsolute(dir)).toBe(true);
    await writeModule(
      dir,
      'solo',
      `export const name = 'solo';
       export const dependsOn = [];
       export function build() { return { services: { ok: true } }; }`,
    );
    const { services, routers } = await loadModules({ services: {} }, dir);
    expect(services.solo).toEqual({ ok: true });
    expect(routers).toEqual([]);
  });

  it('vòng phụ thuộc làm loadModules ném lỗi nêu tên các mô-đun', async () => {
    await writeModule(
      dir,
      'a',
      `export const name = 'a'; export const dependsOn = ['b'];
       export function build() { return {}; }`,
    );
    await writeModule(
      dir,
      'b',
      `export const name = 'b'; export const dependsOn = ['a'];
       export function build() { return {}; }`,
    );
    await expect(loadModules({ services: {} }, dir)).rejects.toThrow(/Vòng phụ thuộc.*\ba\b.*\bb\b/);
  });

  it('phụ thuộc vào mô-đun không tồn tại làm loadModules ném lỗi nêu tên', async () => {
    await writeModule(
      dir,
      'a',
      `export const name = 'a'; export const dependsOn = ['ghost'];
       export function build() { return {}; }`,
    );
    await expect(loadModules({ services: {} }, dir)).rejects.toThrow(/ghost/);
  });

  it('chỉ truyền cho mô-đun các services mà nó khai báo trong dependsOn', async () => {
    await writeModule(
      dir,
      'a',
      `export const name = 'a'; export const dependsOn = [];
       export function build() { return { services: { id: 'A' } }; }`,
    );
    await writeModule(
      dir,
      'b',
      `export const name = 'b'; export const dependsOn = [];
       export function build(ctx) { return { services: { keys: Object.keys(ctx.services) } }; }`,
    );
    const { services } = await loadModules({ services: {} }, dir);
    expect(services.b.keys).toEqual([]);
  });
});
