#!/usr/bin/env node
// F7 / F8 test, with no VS Code involved and nothing installed: `xcheck allowlist --write` against a temp settings file,
// and `xcheck watch` against a temp extensions folder (never the real ~/.vscode/extensions).
// The unpacked folder is a harmless clean fixture (C02 snippets), copied in while the watcher runs.
// Run: node test/allowlist-watch.mjs [--notify]   (--notify raises the real macOS notification)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readZip } from '../src/zip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const XC = path.join(ROOT, 'bin/xcheck.mjs');
const notify = process.argv.includes('--notify');
let fail = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? '  ' + extra : ''}`); if (!ok) fail++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xcheck-f7f8-'));
const pins = path.join(ROOT, 'pins/approved-t3-2026-11-26.json');

// ---- F7: allowlist ----
const printed = spawnSync('node', [XC, 'allowlist', '--pins', pins], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
check('allowlist prints the block and writes nothing', printed.status === 0 && /"\*": false/.test(printed.stdout) && /nothing written/.test(printed.stdout));
const settings = path.join(tmp, 'settings.json');
fs.writeFileSync(settings, JSON.stringify({ 'editor.fontSize': 14, 'extensions.autoUpdate': false, 'extensions.allowed': { old: true } }, null, 2));
const w = spawnSync('node', [XC, 'allowlist', '--write', '--pins', pins, '--settings', settings], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
const after = JSON.parse(fs.readFileSync(settings, 'utf8'));
const allowed = after['extensions.allowed'];
check('--write merges: other keys untouched', after['editor.fontSize'] === 14 && after['extensions.autoUpdate'] === false);
check('--write: "*" false, 7 extensions at exact versions, old rule replaced', allowed['*'] === false && Object.keys(allowed).length === 8 && !allowed.old && allowed['esbenp.prettier-vscode'][0] === '12.4.0');
check('--write made a backup first', fs.readdirSync(tmp).some((f) => f.startsWith('settings.json.bak-xcheck-')));
fs.writeFileSync(settings, '{\n  // a comment\n  "editor.fontSize": 14\n}\n');
const refused = spawnSync('node', [XC, 'allowlist', '--write', '--pins', pins, '--settings', settings], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
check('--write refuses a settings file with comments and leaves it alone', refused.status !== 0 && fs.readFileSync(settings, 'utf8').includes('// a comment'), refused.stderr.trim().slice(0, 90));
const plist = spawnSync('node', [XC, 'watch', '--print-plist', '--dir', path.join(tmp, 'ext')], { encoding: 'utf8' });
check('--print-plist prints a plist and installs nothing', /<key>Label<\/key>/.test(plist.stdout) && !fs.existsSync(path.join(os.homedir(), 'Library/LaunchAgents/info.xcheck.watch.plist')));

// ---- F8: watch ----
const dir = path.join(tmp, 'extensions');
fs.mkdirSync(dir);
const logFile = path.join(tmp, 'watch.log.jsonl');
const args = [XC, 'watch', '--dir', dir, '--pins', pins, '--log', logFile, '--once', '--timeout', '60'];
if (!notify) args.push('--no-notify');
const child = spawn('node', args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1' } });
let out = '';
child.stdout.on('data', (d) => { out += d; });
child.stderr.on('data', (d) => { out += d; });
await new Promise((r) => setTimeout(r, 1500)); // let it start
const entries = readZip(fs.readFileSync(path.join(ROOT, 'fixtures/clean/c02-snippets.vsix')));
const extDir = path.join(dir, 'clean.c02-snippets-1.0.0');
const copyStart = Date.now();
for (const [name, data] of entries) {
  if (!name.startsWith('extension/')) continue;
  const p = path.join(extDir, name.slice('extension/'.length));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, data);
}
const copyDone = Date.now();
const exited = await new Promise((res) => { child.on('exit', (c) => res(c)); setTimeout(() => res('timeout'), 40000); });
if (exited === 'timeout') child.kill('SIGTERM'); // our own child, exact PID
const rows = fs.readFileSync(logFile, 'utf8').trim().split('\n').map(JSON.parse);
const hit = rows.find((r) => r.event === 'unpinned');
check('watch noticed the unpinned folder', !!hit, hit ? `${hit.id} ${hit.verdict}` : out.slice(0, 200));
if (hit) {
  console.log(`     copy took ${copyDone - copyStart} ms; folder first seen to scan done ${hit.appeared_to_scan_done_ms} ms (scan itself ${hit.scan_ms} ms); to notification returned ${hit.appeared_to_notify_returned_ms} ms; notify error: ${hit.notify_error}`);
  check('it printed the disable command and did not touch the folder', /code --disable-extension /.test(out) && fs.existsSync(path.join(extDir, 'package.json')));
}
check('the command it printed is only printed, not run (the folder is still there)', fs.existsSync(extDir));
fs.copyFileSync(logFile, path.join(ROOT, 'results/f8-watch-test.log.jsonl'));
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
