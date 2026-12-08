// F8: second layer, detection after the fact. Watches an extensions folder (default ~/.vscode/extensions). When a folder appears
// that is not in the pin file (same id and version), it runs a rules-only scan at once and raises a macOS notification with the
// verdict and the extension id. It never disables, deletes or quarantines anything: it prints the command for you to run.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { scanTree } from './scan.mjs';
import { makeResolver } from './rules/chain.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The folder name is publisher.name-version[-platform]; the manifest inside is the truth.
function readManifest(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8').replace(/^﻿/, '')); } catch { return null; }
}

export function isPinned(pins, manifest) {
  const id = `${manifest.publisher}.${manifest.name}`.toLowerCase();
  const p = pins.data.pins[id];
  return !!p && p.version === manifest.version;
}

function notify(title, text) {
  return new Promise((resolve) => {
    const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    execFile('/usr/bin/osascript', ['-e', `display notification "${esc(text)}" with title "${esc(title)}"`], (err) => resolve(err ? err.message : null));
  });
}

export function launchdPlist(nodePath, xcheckPath, dir) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>info.xcheck.watch</string>
  <key>ProgramArguments</key><array><string>${nodePath}</string><string>${xcheckPath}</string><string>watch</string><string>--dir</string><string>${dir}</string></array>
  <key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
</dict></plist>
`;
}

export async function watch({ dir, pins, log = console.log, logFile = null, notifyOn = true, once = false, timeoutS = 0 }) {
  fs.mkdirSync(dir, { recursive: true });
  const seen = new Set(fs.readdirSync(dir));
  const resolve = makeResolver([dir]);
  const rec = (o) => { const line = JSON.stringify({ t: new Date().toISOString(), ...o }); if (logFile) fs.appendFileSync(logFile, line + '\n'); };
  log(`watching ${dir}: ${seen.size} folder(s) already there are ignored`);
  rec({ event: 'start', dir, existing: [...seen] });
  const pending = new Set();
  let handled = 0;
  async function handle(name) {
    if (pending.has(name)) return;
    pending.add(name);
    const appeared = Date.now();
    const full = path.join(dir, name);
    try {
      // The folder appears before its files are written: wait until package.json parses and the file count is stable.
      let manifest = null, last = -1, stable = 0;
      for (let i = 0; i < 100 && stable < 2; i++) {
        manifest = readManifest(full);
        const n = fs.existsSync(full) ? fs.readdirSync(full).length : 0;
        stable = manifest && n === last ? stable + 1 : 0;
        last = n;
        await sleep(100);
      }
      if (!manifest) { rec({ event: 'ignored', name, why: 'no readable package.json' }); return; }
      const id = `${manifest.publisher}.${manifest.name}`.toLowerCase();
      if (isPinned(pins, manifest)) { log(`pinned: ${id} ${manifest.version}`); rec({ event: 'pinned', id, version: manifest.version }); return; }
      const t0 = Date.now();
      const tree = await scanTree(full, { pins, resolve, layers: new Set(['rules']) });
      const r = tree.root;
      const t1 = Date.now();
      const text = `${r.verdict}: ${id} ${r.version} is on disk and not pinned. ${String(r.reason).slice(0, 120)}`;
      const nerr = notifyOn ? await notify('xcheck: unpinned extension', text) : 'notifications off';
      const t2 = Date.now();
      log(`${r.verdict} ${id} ${r.version} (not pinned)\n  ${r.reason}\n  to disable it yourself: code --disable-extension ${id}`);
      rec({ event: 'unpinned', id, version: r.version, verdict: r.verdict, reason: r.reason, appeared_to_scan_done_ms: t1 - appeared, scan_ms: t1 - t0,
        appeared_to_notify_returned_ms: t2 - appeared, notify_error: nerr, command_printed: `code --disable-extension ${id}` });
      handled++;
    } catch (e) { rec({ event: 'error', name, error: e.message }); log(`error on ${name}: ${e.message}`); }
    finally { pending.delete(name); }
  }
  const w = fs.watch(dir, (ev, name) => {
    if (!name || seen.has(name)) return;
    if (!fs.existsSync(path.join(dir, name))) return;
    seen.add(name);
    handle(name).then(() => { if (once && handled) w.close(); });
  });
  if (timeoutS) setTimeout(() => w.close(), timeoutS * 1000).unref?.();
  await new Promise((res) => w.on('close', res));
  rec({ event: 'stop' });
}
