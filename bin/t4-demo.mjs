#!/usr/bin/env node
// T4: the model-download check, on dummy files made here. Nothing is downloaded and nothing is loaded.
// The pickle file is DATA ONLY (a dict holding a list of four floats, no imports), so it is harmless even if
// something did unpickle it. The point it makes: the checker refuses the FORMAT, because a pickle is a program
// that can name any code to run, and you can't tell a harmless one from a hostile one without trusting it.
//   node bin/t4-demo.mjs            build fixtures/t4/ and check each folder
//   node bin/t4-demo.mjs --build    only build
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'fixtures/t4');
const W = [1.0, 2.0, 3.0, 4.0];

function safetensors(values) {
  const data = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => data.writeFloatLE(v, i * 4));
  let header = JSON.stringify({ __metadata__: { format: 'pt', note: 'xcheck T4 dummy' }, weight: { dtype: 'F32', shape: [2, 2], data_offsets: [0, data.length] } });
  while ((header.length + 8) % 8) header += ' ';
  const len = Buffer.alloc(8); len.writeBigUInt64LE(BigInt(header.length));
  return Buffer.concat([len, Buffer.from(header), data]);
}

// Protocol 2 pickle of {"weight": [1.0, 2.0, 3.0, 4.0]}: EMPTY_DICT, key, EMPTY_LIST, MARK, 4x BINFLOAT, APPENDS, SETITEM, STOP.
function dataOnlyPickle(values) {
  const parts = [Buffer.from([0x80, 0x02, 0x7d, 0x71, 0x00, 0x58])];
  const key = Buffer.from('weight'); const kl = Buffer.alloc(4); kl.writeUInt32LE(key.length);
  parts.push(kl, key, Buffer.from([0x71, 0x01, 0x5d, 0x71, 0x02, 0x28]));
  for (const v of values) { const b = Buffer.alloc(9); b[0] = 0x47; b.writeDoubleBE(v, 1); parts.push(b); }
  parts.push(Buffer.from([0x65, 0x73, 0x2e]));
  return Buffer.concat(parts);
}

function gguf() { // header only: magic, version 3, 0 tensors, 0 metadata entries
  const b = Buffer.alloc(24); b.write('GGUF', 0, 'latin1'); b.writeUInt32LE(3, 4); return b;
}

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const put = (dir, files) => { fs.mkdirSync(path.join(OUT, dir), { recursive: true }); for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(OUT, dir, k), v); };
const config = JSON.stringify({ model_type: 'dummy', hidden_size: 2 }, null, 2);

const good = safetensors(W);
const bad = Buffer.from(good); bad[bad.length - 1] ^= 0x01; // one bit flipped in the last weight
put('1-safetensors-pinned', { 'model.safetensors': good, 'config.json': config });
put('2-pickle-bin', { 'pytorch_model.bin': dataOnlyPickle(W), 'config.json': config });
put('3-pickle-disguised', { 'model.safetensors': dataOnlyPickle(W), 'config.json': config });
put('4-safetensors-tampered', { 'model.safetensors': bad, 'config.json': config });
put('5-remote-code', { 'model.safetensors': good, 'config.json': JSON.stringify({ model_type: 'dummy', auto_map: { AutoModel: 'modeling_dummy.DummyModel' } }, null, 2),
  'modeling_dummy.py': '# Placeholder. A real repository would put the model code here, and loading it would need trust_remote_code.\n' });
put('6-gguf', { 'model.gguf': gguf() });
fs.writeFileSync(path.join(OUT, 't4.lock.json'), JSON.stringify({
  dummy: { repo: 'xcheck/t4-dummy', revision: null, weights_sha256: { 'model.safetensors': sha(good) } },
  'dummy-gguf': { repo: 'xcheck/t4-dummy-gguf', revision: null, weights_sha256: { 'model.gguf': sha(gguf()) } },
}, null, 2) + '\n');

if (process.argv.includes('--build')) { console.log(`built ${OUT}`); process.exit(0); }
const lock = path.join(OUT, 't4.lock.json');
const runs = [['1-safetensors-pinned', 'dummy'], ['2-pickle-bin', 'dummy'], ['3-pickle-disguised', 'dummy'], ['4-safetensors-tampered', 'dummy'], ['5-remote-code', 'dummy'], ['6-gguf', 'dummy-gguf']];
for (const [dir, key] of runs) {
  console.log(`\n$ xcheck model fixtures/t4/${dir} --lock fixtures/t4/t4.lock.json --key ${key}`);
  try { process.stdout.write(execFileSync(process.execPath, [path.join(ROOT, 'bin/xcheck.mjs'), 'model', path.join(OUT, dir), '--lock', lock, '--key', key], { encoding: 'utf8' })); }
  catch (e) { process.stdout.write(e.stdout || ''); console.log(`(exit ${e.status})`); }
}
