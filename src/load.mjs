// Load a VS Code extension from a .vsix file or an installed extension folder into memory.
// Nothing from the extension is executed or required: files are read as bytes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readZip, LIMITS } from './zip.mjs';

const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx', '.json', '.jsonc', '.md',
  '.markdown', '.txt', '.html', '.htm', '.css', '.yml', '.yaml', '.xml', '.vsixmanifest', '.sh', '.ps1', '.py',
  '.bat', '.cmd', '.toml', '.ini', '.svg', '.map', '.d.ts', '.code-snippets', '.tmlanguage', '.tmLanguage', '']);
export const CODE_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx', '.sh', '.ps1', '.py', '.bat', '.cmd']);
export const DOC_EXT = new Set(['.md', '.markdown', '.txt']);

export function isText(name, buf) {
  const ext = path.extname(name).toLowerCase();
  if (!TEXT_EXT.has(ext)) return false;
  const n = Math.min(buf.length, 8192);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return false;
  return true;
}

function walk(dir, root, out, limits, state) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    const rel = path.relative(root, full).split(path.sep).join('/');
    if (ent.isSymbolicLink()) { state.symlinks.push(rel); continue; } // never followed
    if (ent.isDirectory()) { walk(full, root, out, limits, state); continue; }
    if (!ent.isFile()) continue;
    const st = fs.statSync(full);
    if (st.size > limits.maxEntryBytes) { state.skipped.push({ path: rel, reason: 'too large', bytes: st.size }); continue; }
    state.total += st.size;
    if (state.total > limits.maxTotalBytes) throw new Error('extension folder is larger than the size cap');
    if (out.size >= limits.maxEntries) throw new Error('too many files');
    out.set(rel, fs.readFileSync(full));
  }
}

// Native executables (Mach-O, ELF, PE) are hashed and listed, never run through the text rules.
export function nativeFormat(buf) {
  if (buf.length < 4) return null;
  const m = buf.readUInt32BE(0);
  if (m === 0xcffaedfe || m === 0xfeedfacf || m === 0xcefaedfe || m === 0xfeedface) return 'Mach-O';
  if (m === 0xcafebabe && buf.length > 8 && buf.readUInt32BE(4) < 40) return 'Mach-O universal';
  if (m === 0x7f454c46) return 'ELF';
  if (buf[0] === 0x4d && buf[1] === 0x5a && buf.length > 0x40) {
    const pe = buf.readUInt32LE(0x3c);
    if (pe + 4 <= buf.length && buf.readUInt32BE(pe) === 0x50450000) return 'PE';
  }
  return null;
}

export function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Returns { source, kind, sha256, files: Map<relpath, Buffer>, manifest, vsixmanifest, id, version, notes }
export function loadExtension(p, limits = LIMITS) {
  const st = fs.statSync(p);
  let files, kind, digest = null;
  const notes = { symlinks: [], skipped: [], total: 0 };
  if (st.isDirectory()) {
    kind = 'folder';
    files = new Map();
    walk(p, p, files, limits, notes);
  } else {
    kind = 'vsix';
    const buf = fs.readFileSync(p);
    digest = sha256(buf);
    const raw = readZip(buf, limits);
    files = new Map();
    for (const [name, data] of raw) {
      // VSIX layout: extension/... is the extension; extension.vsixmanifest and [Content_Types].xml sit at the top.
      if (name.startsWith('extension/')) files.set(name.slice('extension/'.length), data);
      else files.set('../' + name, data);
    }
  }
  notes.native = [];
  for (const [name, data] of files) {
    const fmt = nativeFormat(data);
    if (fmt) notes.native.push({ path: name, format: fmt, bytes: data.length, sha256: sha256(data) });
  }
  notes.native.sort((a, b) => a.path.localeCompare(b.path));
  const pj = files.get('package.json');
  if (!pj) throw new Error(`no package.json in ${p}`);
  let manifest;
  try { manifest = JSON.parse(pj.toString('utf8').replace(/^﻿/, '')); }
  catch (e) { throw new Error(`package.json is not valid JSON: ${e.message}`); }
  const vsm = files.get('../extension.vsixmanifest') || files.get('.vsixmanifest') || null;
  const vsixmanifest = vsm ? parseVsixManifest(vsm.toString('utf8')) : null;
  if (!digest) {
    // Folder: a stable digest over sorted (path, sha256) pairs.
    const h = crypto.createHash('sha256');
    for (const k of [...files.keys()].sort()) h.update(k + '\0' + sha256(files.get(k)) + '\n');
    digest = h.digest('hex');
  }
  const id = `${manifest.publisher || '(no-publisher)'}.${manifest.name || '(no-name)'}`.toLowerCase();
  return { source: p, kind, sha256: digest, files, manifest, vsixmanifest, id, version: manifest.version || null, notes };
}

function parseVsixManifest(xml) {
  const m = xml.match(/<Identity\b([^>]*)>/i);
  if (!m) return {};
  const attrs = {};
  for (const a of m[1].matchAll(/(\w+)\s*=\s*"([^"]*)"/g)) attrs[a[1]] = a[2];
  return { publisher: attrs.Publisher, id: attrs.Id, version: attrs.Version };
}

export function repoUrl(manifest) {
  const r = manifest.repository;
  if (!r) return null;
  return (typeof r === 'string' ? r : r.url || null)?.replace(/^git\+/, '').replace(/\.git$/, '').toLowerCase() || null;
}
