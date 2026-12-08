// Model-download check. Accepts safetensors and GGUF, refuses pickle in any disguise, refuses anything that
// would need trust_remote_code, and hashes every weights file against a pinned lock.
// Nothing here loads or unpickles anything: the pickle stream is only disassembled, to show what it WOULD
// import and call if a loader like torch.load(weights_only=False) or pickle.load() opened it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readZip } from './zip.mjs';

const PICKLE_EXT = new Set(['.bin', '.pt', '.pth', '.ckpt', '.pkl', '.pickle', '.joblib', '.dat', '.npz']);
const ST_DTYPES = new Set(['BOOL', 'U8', 'I8', 'F8_E5M2', 'F8_E4M3', 'F8_E8M0', 'F4', 'F6_E2M3', 'F6_E3M2', 'I16', 'U16', 'F16', 'BF16',
  'I32', 'U32', 'F32', 'F64', 'I64', 'U64', 'C64']);
// Imports that mean "this file runs code when loaded".
const DANGEROUS = /^(os|posix|nt|subprocess|sys|shutil|socket|builtins\.(eval|exec|compile|open|__import__|getattr)|__builtin__\.(eval|exec)|runpy|importlib|pty|webbrowser|requests|urllib|http\.client)(\.|$)/;

export function sniff(buf) {
  if (buf.length >= 4 && buf.toString('latin1', 0, 4) === 'GGUF') return 'gguf';
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return 'zip';
  if (buf.length >= 6 && buf[0] === 0x93 && buf.toString('latin1', 1, 6) === 'NUMPY') return 'npy';
  if (buf.length >= 2 && buf[0] === 0x80 && buf[1] >= 2 && buf[1] <= 5) return 'pickle';
  if (buf.length >= 9) {
    const n = Number(buf.readBigUInt64LE(0));
    if (n > 1 && n < 100_000_000 && buf[8] === 0x7b) return 'safetensors';
  }
  // Protocol 0/1 pickles are text-ish opcodes ending in STOP ('.').
  if (buf.length >= 2 && buf[buf.length - 1] === 0x2e && /^[(cS}\]IFLV0-9a-z]/.test(String.fromCharCode(buf[0]))) return 'pickle?';
  return 'unknown';
}

export function checkSafetensors(fd, size) {
  const head = Buffer.alloc(8);
  fs.readSync(fd, head, 0, 8, 0);
  const n = Number(head.readBigUInt64LE(0));
  if (n > size - 8) return { ok: false, why: 'header length runs past the end of the file' };
  const hb = Buffer.alloc(n);
  fs.readSync(fd, hb, 0, n, 8);
  let h;
  try { h = JSON.parse(hb.toString('utf8')); } catch (e) { return { ok: false, why: `header is not JSON: ${e.message}` }; }
  const dataLen = size - 8 - n;
  const spans = [];
  let tensors = 0;
  for (const [k, v] of Object.entries(h)) {
    if (k === '__metadata__') {
      if (typeof v !== 'object' || Object.values(v).some((x) => typeof x !== 'string')) return { ok: false, why: '__metadata__ must map strings to strings' };
      continue;
    }
    if (!ST_DTYPES.has(v?.dtype)) return { ok: false, why: `tensor ${k}: unknown dtype ${v?.dtype}` };
    if (!Array.isArray(v.shape) || !Array.isArray(v.data_offsets) || v.data_offsets.length !== 2) return { ok: false, why: `tensor ${k}: bad shape/offsets` };
    const [a, b] = v.data_offsets;
    if (!(Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= a && b <= dataLen)) return { ok: false, why: `tensor ${k}: offsets outside the data` };
    spans.push([a, b]); tensors++;
  }
  spans.sort((x, y) => x[0] - y[0]);
  for (let i = 1; i < spans.length; i++) if (spans[i][0] < spans[i - 1][1]) return { ok: false, why: 'tensor data overlaps' };
  return { ok: true, tensors, header_bytes: n, metadata: h.__metadata__ || null };
}

// A small pickle disassembler: enough to list the GLOBAL / STACK_GLOBAL imports and REDUCE calls.
// It stops at the first opcode it does not know; the file is refused either way.
export function pickleImports(buf, maxOps = 200000) {
  const imports = [], calls = [];
  const strs = [];
  let i = 0, ops = 0, note = null;
  const u8 = () => buf[i++], u16 = () => { const v = buf.readUInt16LE(i); i += 2; return v; };
  const u32 = () => { const v = buf.readUInt32LE(i); i += 4; return v; };
  const line = () => { const e = buf.indexOf(0x0a, i); const s = buf.toString('latin1', i, e < 0 ? buf.length : e); i = e < 0 ? buf.length : e + 1; return s; };
  const take = (n) => { const s = buf.subarray(i, i + n); i += n; return s; };
  const FIXED = { 0x4b: 1, 0x4d: 2, 0x4a: 4, 0x47: 8, 0x68: 1, 0x6a: 4, 0x71: 1, 0x72: 4, 0x8a: -1, 0x8b: -4, 0x82: 1, 0x83: 2, 0x84: 4, 0x95: 8 };
  const NOARG = new Set([0x28, 0x29, 0x2e, 0x30, 0x31, 0x32, 0x4e, 0x52, 0x5d, 0x61, 0x62, 0x64, 0x65, 0x6c, 0x73, 0x74, 0x75, 0x7d,
    0x85, 0x86, 0x87, 0x88, 0x89, 0x8f, 0x90, 0x91, 0x92, 0x93, 0x94, 0x81, 0x97, 0x98, 0x51, 0x6f]);
  while (i < buf.length && ops++ < maxOps) {
    const op = u8();
    if (op === 0x2e) break; // STOP
    if (op === 0x80) { u8(); continue; } // PROTO
    if (op === 0x63) { const mod = line(), name = line(); imports.push(`${mod}.${name}`); continue; } // GLOBAL
    if (op === 0x93) { const name = strs.pop(), mod = strs.pop(); imports.push(`${mod}.${name}`); continue; } // STACK_GLOBAL
    if (op === 0x52) { calls.push(imports[imports.length - 1] || '?'); continue; } // REDUCE
    if (op === 0x69) { const mod = line(), name = line(); imports.push(`${mod}.${name}`); calls.push(`${mod}.${name}`); continue; } // INST
    if (NOARG.has(op)) continue;
    if (op === 0x8c) { strs.push(take(u8()).toString('utf8')); continue; } // SHORT_BINUNICODE
    if (op === 0x58) { strs.push(take(u32()).toString('utf8')); continue; } // BINUNICODE
    if (op === 0x8d) { const n = Number(buf.readBigUInt64LE(i)); i += 8; strs.push(take(n).toString('utf8')); continue; }
    if (op === 0x55) { strs.push(take(u8()).toString('latin1')); continue; } // SHORT_BINSTRING
    if (op === 0x54) { strs.push(take(u32()).toString('latin1')); continue; } // BINSTRING
    if (op === 0x43) { take(u8()); continue; } // SHORT_BINBYTES
    if (op === 0x42) { take(u32()); continue; } // BINBYTES
    if (op === 0x8e) { const n = Number(buf.readBigUInt64LE(i)); i += 8; take(n); continue; }
    if (op === 0x96) { const n = Number(buf.readBigUInt64LE(i)); i += 8; take(n); continue; } // BYTEARRAY8
    if (op === 0x53 || op === 0x56) { strs.push(line().replace(/^'|'$/g, '')); continue; } // STRING / UNICODE (text)
    if ([0x49, 0x4c, 0x46, 0x67, 0x70, 0x50].includes(op)) { line(); continue; } // INT LONG FLOAT GET PUT PERSID
    if (op in FIXED) { const n = FIXED[op]; if (n > 0) take(n); else take(n === -1 ? u8() : u32()); continue; }
    note = `stopped at unknown opcode 0x${op.toString(16)} (offset ${i - 1})`;
    break;
  }
  const dangerous = [...new Set(imports.filter((x) => DANGEROUS.test(x)))];
  return { imports: [...new Set(imports)], calls: [...new Set(calls)], dangerous, note };
}

function sha256File(p) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(p, 'r');
  const b = Buffer.alloc(1 << 24);
  let n;
  while ((n = fs.readSync(fd, b, 0, b.length, null)) > 0) h.update(b.subarray(0, n));
  fs.closeSync(fd);
  return h.digest('hex');
}

export function checkFile(p, { expectSha } = {}) {
  const name = path.basename(p);
  const ext = path.extname(name).toLowerCase();
  const st = fs.statSync(p);
  const fd = fs.openSync(p, 'r');
  const head = Buffer.alloc(Math.min(st.size, 64));
  fs.readSync(fd, head, 0, head.length, 0);
  let fmt = sniff(head);
  if (fmt === 'safetensors' && ext !== '.safetensors') fmt = 'safetensors';
  const r = { file: name, bytes: st.size, extension: ext || '(none)', format: fmt, decision: 'REFUSE', why: [] };
  try {
    if (fmt === 'safetensors') {
      const c = checkSafetensors(fd, st.size);
      if (c.ok) { r.decision = 'ACCEPT'; r.tensors = c.tensors; } else r.why.push(`not a valid safetensors file: ${c.why}`);
      if (ext !== '.safetensors') r.why.push(`safetensors content under a ${ext || 'missing'} extension`);
    } else if (fmt === 'gguf') {
      const v = Buffer.alloc(4); fs.readSync(fd, v, 0, 4, 4);
      r.gguf_version = v.readUInt32LE(0);
      if (r.gguf_version >= 2 && r.gguf_version <= 3) r.decision = 'ACCEPT'; else r.why.push(`unknown GGUF version ${r.gguf_version}`);
      if (ext !== '.gguf') r.why.push(`GGUF content under a ${ext || 'missing'} extension`);
    } else if (fmt === 'pickle' || fmt === 'pickle?') {
      const all = st.size <= 256 * 1024 * 1024 ? fs.readFileSync(p) : head;
      const d = pickleImports(all);
      r.why.push('pickle: loading it can run any code the file names');
      if (['.safetensors', '.gguf'].includes(ext)) r.why.push(`pickle content disguised with a ${ext} extension`);
      r.pickle = d;
    } else if (fmt === 'zip') {
      const all = fs.readFileSync(p);
      let entries;
      try { entries = readZip(all, { maxEntries: 100000, maxEntryBytes: 2 ** 31, maxTotalBytes: 2 ** 33, maxRatio: 10000 }); } catch (e) { entries = null; r.why.push(`zip: ${e.message}`); }
      const pk = entries && [...entries.keys()].filter((k) => k.endsWith('.pkl'));
      if (pk?.length) {
        r.format = 'pytorch-zip (pickle inside)';
        r.pickle = pickleImports(entries.get(pk[0]));
        r.why.push(`PyTorch zip archive with ${pk.join(', ')}: a pickle, whatever the extension says`);
      } else r.why.push('zip archive: not a weights format this check accepts');
    } else if (fmt === 'npy') {
      const h = head.toString('latin1');
      r.why.push(/'descr':\s*'\|O'/.test(h) ? '.npy with object dtype: needs allow_pickle, i.e. a pickle' : '.npy: not a weights format this check accepts');
    } else {
      r.why.push('unknown format');
    }
    if (PICKLE_EXT.has(ext) && r.decision === 'ACCEPT') { r.decision = 'REFUSE'; r.why.push(`${ext} is a pickle extension; loaders may unpickle it by name`); }
    if (r.decision === 'ACCEPT' && expectSha !== undefined) {
      r.sha256 = sha256File(p);
      if (!expectSha) { r.decision = 'REFUSE'; r.why.push('not in the lock: no pinned hash for this file'); }
      else if (r.sha256 !== expectSha) { r.decision = 'REFUSE'; r.why.push(`sha256 ${r.sha256.slice(0, 16)}… does not match the pinned ${expectSha.slice(0, 16)}…`); }
      else r.hash = 'matches the pin';
    }
  } finally { fs.closeSync(fd); }
  return r;
}

const WEIGHTS = /\.(safetensors|gguf|bin|pt|pth|ckpt|pkl|pickle|joblib|npy|npz|h5|msgpack|onnx|dat)$/i;

// A file or a model folder (e.g. an HF cache snapshot). lock: { repo, revision, weights_sha256 } entry or null.
export function checkModel(target, lock = null) {
  const st = fs.statSync(target);
  const dir = st.isDirectory() ? target : path.dirname(target);
  const files = st.isDirectory() ? fs.readdirSync(target).filter((f) => !f.startsWith('.')) : [path.basename(target)];
  const out = { target, files: [], notes: [], decision: 'ACCEPT' };
  if (lock) {
    const m = path.resolve(target).match(/snapshots\/([0-9a-f]{40})(\/|$)/);
    if (m && lock.revision && m[1] !== lock.revision) out.notes.push({ decision: 'REFUSE', why: `revision ${m[1]} is not the pinned ${lock.revision}` });
    if (m && lock.revision && m[1] === lock.revision) out.revision = 'matches the pin';
  }
  for (const f of files) {
    const p = path.join(dir, f);
    if (/\.py$/.test(f)) out.notes.push({ decision: 'REFUSE', why: `${f}: Python code in the model folder (loading it needs trust_remote_code)` });
    if (f === 'config.json') {
      try { const c = JSON.parse(fs.readFileSync(p, 'utf8')); if (c.auto_map) out.notes.push({ decision: 'REFUSE', why: 'config.json has auto_map: custom code, needs trust_remote_code' }); } catch {}
    }
    if (!WEIGHTS.test(f)) continue;
    const expect = lock ? (lock.weights_sha256?.[f] ?? null) : undefined;
    if (lock && lock.excluded?.includes(f)) continue;
    out.files.push(checkFile(p, { expectSha: expect }));
  }
  if (lock) for (const f of Object.keys(lock.weights_sha256 || {})) if (!files.includes(f)) out.notes.push({ decision: 'REFUSE', why: `pinned file missing: ${f}` });
  if (!out.files.length) out.notes.push({ decision: 'REFUSE', why: 'no weights file found' });
  if (out.files.some((r) => r.decision === 'REFUSE') || out.notes.some((n) => n.decision === 'REFUSE')) out.decision = 'REFUSE';
  return out;
}
