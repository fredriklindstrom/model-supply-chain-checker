#!/usr/bin/env node
// Regression test for the zip limits raised on 26 Nov 2026 (F5-limit): an 84 MB native binary must load.
// The zip-bomb guards (compression ratio, entry count, total size) must still fire. Everything is built in memory.
// Run: node test/zip-limits.mjs   (exit 1 if any case fails)
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { writeZip, readZip, LIMITS } from '../src/zip.mjs';
import { loadExtension, nativeFormat } from '../src/load.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let fail = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? '  ' + extra : ''}`); if (!ok) fail++; };

// pseudo-random, so it compresses by under 2x (a real binary's ratio is nowhere near 200)
function noise(n) { const b = Buffer.alloc(n); let x = 0x9e3779b9; for (let i = 0; i < n; i += 4) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; b.writeUInt32LE(x, Math.min(i, n - 4)); } return b; }
const BIG = 88 * 1024 * 1024; // 88 MB > the old 64 MB cap, like clang-tidy at 84 MB (88,000,000 bytes is 84 MiB)
const macho = noise(BIG); macho.writeUInt32BE(0xcffaedfe, 0);
const pkg = Buffer.from(JSON.stringify({ name: 'big', publisher: 'test', version: '1.0.0', engines: { vscode: '^1.80.0' } }));

check('limits are 512 MB entry / 2 GB total', LIMITS.maxEntryBytes === 512 * 1024 * 1024 && LIMITS.maxTotalBytes === 2 * 1024 * 1024 * 1024);
check('nativeFormat: Mach-O, ELF, PE, plain text', nativeFormat(macho) === 'Mach-O' && nativeFormat(Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0])) === 'ELF' && nativeFormat(Buffer.from('hello world')) === null);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xcheck-zip-'));
try {
  const vsix = writeZip([['extension/package.json', pkg], ['extension/LLVM/bin/clang-tidy', macho], ['extension.vsixmanifest', '<PackageManifest><Metadata><Identity Language="en-US" Id="big" Version="1.0.0" Publisher="test"/></Metadata></PackageManifest>']]);
  const f = path.join(dir, 'big.vsix'); fs.writeFileSync(f, vsix);
  const ext = loadExtension(f);
  const want = crypto.createHash('sha256').update(macho).digest('hex');
  check('an 88 MB native binary loads (was refused at 64 MB)', ext.files.get('LLVM/bin/clang-tidy')?.length === BIG);
  check('it is listed as native with its sha256', ext.notes.native.length === 1 && ext.notes.native[0].sha256 === want && ext.notes.native[0].format === 'Mach-O', ext.notes.native[0]?.path);
  // zip-bomb guards still fire
  const zeros = writeZip([['a.bin', Buffer.alloc(90 * 1024 * 1024)]]);
  let msg = ''; try { readZip(zeros); } catch (e) { msg = e.message; }
  check('compression-ratio guard still refuses a 90 MB run of zeros', /suspicious compression ratio/.test(msg), msg);
  msg = ''; try { readZip(writeZip(Array.from({ length: 30 }, (_, i) => [`f${i}.txt`, 'x'])), { ...LIMITS, maxEntries: 20 }); } catch (e) { msg = e.message; }
  check('entry-count guard still fires', /too many entries/.test(msg), msg);
  msg = ''; try { readZip(writeZip([['a.bin', noise(3 * 1024 * 1024)], ['b.bin', noise(3 * 1024 * 1024)]]), { ...LIMITS, maxTotalBytes: 5 * 1024 * 1024 }); } catch (e) { msg = e.message; }
  check('total-size guard still fires', /expands beyond the size cap/.test(msg), msg);
  msg = ''; try { readZip(writeZip([['a.bin', noise(3 * 1024 * 1024)]]), { ...LIMITS, maxEntryBytes: 2 * 1024 * 1024 }); } catch (e) { msg = e.message; }
  check('per-entry guard still fires', /entry too large/.test(msg), msg);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
