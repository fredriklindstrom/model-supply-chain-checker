// Rule: what this extension pulls in. extensionPack and extensionDependencies install other extensions,
// which are then checked the same way (scan.mjs follows the chain; this rule reports the links).
import fs from 'node:fs';
import path from 'node:path';
import { loadExtension } from '../load.mjs';

export function depsOf(manifest) {
  const pack = (Array.isArray(manifest.extensionPack) ? manifest.extensionPack : []).map((s) => String(s).toLowerCase());
  const deps = (Array.isArray(manifest.extensionDependencies) ? manifest.extensionDependencies : []).map((s) => String(s).toLowerCase());
  return { pack, deps, all: [...new Set([...pack, ...deps])] };
}

export function ruleChain(ext, ctx = {}) {
  const findings = [];
  const { pack, deps, all } = depsOf(ext.manifest);
  if (!all.length) return findings;
  const pinned = ctx.pinned?.dependencies ? new Set(ctx.pinned.dependencies) : null;
  for (const id of all) {
    const kind = pack.includes(id) ? 'extensionPack' : 'extensionDependencies';
    if (pinned && !pinned.has(id)) {
      findings.push({ rule: 'chain', severity: 'review', file: 'package.json', line: null,
        detail: `new ${kind} entry since pinned ${ctx.pinned.version}: ${id} (installed alongside, checked below)`, data: { id, kind } });
    } else {
      findings.push({ rule: 'chain', severity: 'info', file: 'package.json', line: null,
        detail: `${kind}: ${id} (installed alongside, checked below)`, data: { id, kind } });
    }
  }
  return findings;
}

// Offline resolver: extension id -> path, from .vsix files and installed-extension folders.
// It never downloads. An id it can't find is reported as unresolved, which is itself a review item.
export function makeResolver(dirs = []) {
  const index = new Map();
  for (const d of dirs) {
    if (!d || !fs.existsSync(d)) continue;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (!(ent.isDirectory() || ent.name.endsWith('.vsix'))) continue;
      if (ent.isDirectory() && !fs.existsSync(path.join(full, 'package.json'))) continue;
      try {
        const e = loadExtension(full);
        const prev = index.get(e.id);
        if (!prev || cmpVer(e.version, prev.version) > 0) index.set(e.id, { path: full, version: e.version });
      } catch { /* not an extension */ }
    }
  }
  return (id) => index.get(id)?.path || null;
}

function cmpVer(a = '0', b = '0') {
  const pa = String(a).split(/[.-]/).map((x) => parseInt(x, 10) || 0), pb = String(b).split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
