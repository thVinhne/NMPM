import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function discoverModules(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  const modules = [];
  for (const entry of entries.filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(dir, entry.name, 'module.js');
    if (!(await stat(file).then((s) => s.isFile(), () => false))) continue;
    // Đường dẫn tuyệt đối kiểu C:\... trên Windows không import trực tiếp được: đổi sang file URL.
    const mod = await import(pathToFileURL(file).href);
    modules.push({
      name: mod.name ?? entry.name,
      dependsOn: mod.dependsOn ?? [],
      build: mod.build,
    });
  }
  return modules;
}

function sortByDependencies(modules) {
  const byName = new Map(modules.map((m) => [m.name, m]));
  const sorted = [];
  const state = new Map(); // name -> 'visiting' | 'done'

  function visit(mod, trail) {
    if (state.get(mod.name) === 'done') return;
    if (state.get(mod.name) === 'visiting') {
      const cycle = [...trail.slice(trail.indexOf(mod.name)), mod.name];
      throw new Error(`Vòng phụ thuộc giữa các mô-đun: ${cycle.join(' -> ')}`);
    }
    state.set(mod.name, 'visiting');
    for (const dep of mod.dependsOn) {
      const depMod = byName.get(dep);
      if (!depMod) {
        throw new Error(`Mô-đun "${mod.name}" phụ thuộc vào mô-đun không tồn tại: "${dep}"`);
      }
      visit(depMod, [...trail, mod.name]);
    }
    state.set(mod.name, 'done');
    sorted.push(mod);
  }

  for (const mod of modules) visit(mod, []);
  return sorted;
}

/**
 * Quét module.js trong từng thư mục con của dir, build theo thứ tự phụ thuộc.
 * Mỗi mô-đun chỉ nhận trong ctx.services các services mà nó khai báo trong dependsOn.
 */
export async function loadModules(ctx, dir) {
  const ordered = sortByDependencies(await discoverModules(dir));
  const services = {};
  const routers = [];
  for (const mod of ordered) {
    const visible = Object.fromEntries(mod.dependsOn.map((dep) => [dep, services[dep]]));
    const built = (await mod.build({ ...ctx, services: visible })) ?? {};
    if (built.services !== undefined) services[mod.name] = built.services;
    if (built.router) routers.push(built.router);
  }
  return { services, routers };
}
