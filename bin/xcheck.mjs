#!/usr/bin/env node
// xcheck: a free local checker for VS Code extensions (and the model files you download).
// Rules first, local models as reviewers. Nothing leaves the machine; nothing from the extension is run.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { scanTree } from '../src/scan.mjs';
import { makeResolver } from '../src/rules/chain.mjs';
import { Pins, DEFAULT_PINS, pinDecision } from '../src/pins.mjs';
import { Guards } from '../src/guards.mjs';
import { Reviewer } from '../src/reviewer.mjs';
import { checkModel } from '../src/modelcheck.mjs';
import { printTree, printModel, paint, C } from '../src/report.mjs';
import { buildAllowed, allowedBlock, writeAllowed, DEFAULT_SETTINGS } from '../src/allowlist.mjs';
import { watch, launchdPlist } from '../src/watch.mjs';

const USAGE = `xcheck: check VS Code extensions before you trust them

  xcheck scan <ext.vsix|folder>      check one extension and everything it installs
  xcheck update <new.vsix|folder>    check an update against the pinned version, pin it only if it passes
  xcheck pin <ext.vsix|folder>       check and pin a first version
  xcheck installed [--dir DIR]       check every installed extension (default ~/.vscode/extensions)
  xcheck model <file|folder>         model download check: safetensors/GGUF only, never pickle
  xcheck allowlist [--write]         print VS Code's extensions.allowed block from the pins (each ALLOW at its exact version, everything else off)
  xcheck watch [--dir DIR]           foreground watcher: scans any unpinned folder that appears in the extensions folder, notifies, never deletes
  xcheck autoupdate                  how to switch VS Code auto-update off (check-then-pin needs it)

options
  --layers rules,guards,reviewer     which layers to run (default: all three)
  --rules-only                       same as --layers rules (no model, no GPU)
  --pins FILE                        pin store (default ${DEFAULT_PINS.replace(os.homedir(), '~')})
  --resolve DIR                      where to find extensions it installs (repeatable; .vsix or folders)
  --of ID                            the pinned extension this update replaces (if its id changed)
  --accept-review                    pin a REVIEW verdict after you have looked
  --accept-block                     pin a BLOCK that came from a guard model alone (no rule, no reviewer), after you have read why
  --lock FILE --key NAME             model check: pinned hashes (e.g. a models.lock.json entry)
  --reviewer llamacpp|ollama|mlx     which runner serves Qwen 3.8 27B (default llamacpp)
  --mock                             stub models, for testing the pipeline without a GPU
  --write                            allowlist: merge the block into VS Code's user settings.json (backs it up first; changes nothing without this flag)
  --settings FILE                    allowlist --write: another settings file (default ~/Library/Application Support/Code/User/settings.json)
  --log FILE                         watch: append a JSON line per event
  --no-notify                        watch: no macOS notification (for tests)
  --print-plist                      watch: print a launchd plist that starts it at login; installs nothing
  --json                             print the full report as JSON
  --verbose                          show info-level findings too

exit code: 0 ALLOW / ACCEPT, 1 REVIEW, 2 BLOCK / REFUSE, 3 error`;

const { values: o, positionals: pos } = parseArgs({ allowPositionals: true, options: {
  layers: { type: 'string' }, 'rules-only': { type: 'boolean' }, pins: { type: 'string' }, resolve: { type: 'string', multiple: true },
  of: { type: 'string' }, 'accept-review': { type: 'boolean' }, 'accept-block': { type: 'boolean' }, lock: { type: 'string' }, key: { type: 'string' }, mock: { type: 'boolean' }, reviewer: { type: 'string' },
  json: { type: 'boolean' }, verbose: { type: 'boolean' }, dir: { type: 'string' }, write: { type: 'boolean' }, settings: { type: 'string' },
  log: { type: 'string' }, 'no-notify': { type: 'boolean' }, 'print-plist': { type: 'boolean' }, once: { type: 'boolean' }, timeout: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });

const cmd = pos[0];
const EXIT = { ALLOW: 0, ACCEPT: 0, REVIEW: 1, BLOCK: 2, REFUSE: 2 };

async function withModels(layers, fn) {
  const mock = o.mock || process.env.XCHECK_MOCK_MODELS === '1';
  const guards = layers.has('guards') ? new Guards({ mock }) : null;
  const reviewer = layers.has('reviewer') ? new Reviewer({ mock, backend: o.reviewer }) : null;
  try {
    if (guards) { process.stderr.write(C.dim('loading guard models…\n')); await guards.start(); }
    if (reviewer) { process.stderr.write(C.dim('starting the reviewer…\n')); await reviewer.start(); }
    return await fn({ guards, reviewer });
  } finally {
    await guards?.stop(); await reviewer?.stop();
  }
}

function layersOpt() {
  if (o['rules-only']) return new Set(['rules']);
  return new Set((o.layers || 'rules,guards,reviewer').split(',').map((s) => s.trim()));
}

async function scanCmd(target, { pinMode = null } = {}) {
  const layers = layersOpt();
  const pins = new Pins(o.pins || DEFAULT_PINS);
  const resolve = makeResolver([...(o.resolve || []), path.dirname(path.resolve(target))]);
  const reviewGuardBlocks = !!(pinMode && o['accept-block']);
  const tree = await withModels(layers, (m) => scanTree(target, { pins, resolve, layers, of: o.of, reviewGuardBlocks, ...m }));
  const r = tree.root;
  if (o.json) console.log(JSON.stringify(tree, null, 2)); else printTree(tree, { verbose: o.verbose });
  if (pinMode) {
    if (pinMode === 'update' && !r.pinned) console.log(C.yel('\nno pinned version to compare with: use `xcheck pin` for a first version'));
    const d = pinDecision(r, { acceptReview: o['accept-review'], acceptBlock: o['accept-block'], tree });
    if (r.same_as_pin) console.log(C.dim('\nidentical to the pinned version; nothing to pin'));
    else if (d.pin) {
      pins.pin(r, 'xcheck', d); console.log(`\n${C.grn('PINNED')} ${r.id} ${r.version} (${d.why}) → ${pins.file.replace(os.homedir(), '~')}`);
      if (pinMode === 'update') allowlistCmd({ after: 'update' });
    }
    else console.log(`\n${C.yel('NOT PINNED')} ${d.why}${r.pinned ? `; still pinned at ${r.pinned.version}` : ''}`);
  }
  return EXIT[r.verdict];
}

async function installedCmd() {
  const dir = o.dir || path.join(os.homedir(), '.vscode/extensions');
  if (!fs.existsSync(dir)) { console.error(`no extensions folder at ${dir}`); return 3; }
  const exts = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'package.json')));
  const layers = layersOpt();
  const pins = new Pins(o.pins || DEFAULT_PINS);
  const resolve = makeResolver([dir]);
  let worstExit = 0;
  const rows = [];
  await withModels(layers, async (m) => {
    for (const d of exts) {
      try {
        const tree = await scanTree(path.join(dir, d.name), { pins, resolve, layers, ...m });
        rows.push(tree);
        const r = tree.root;
        console.log(`${paint(r.verdict).padEnd(6)}  ${r.id} ${r.version}\n${C.dim('        ' + r.reason.slice(0, 140))}`);
        worstExit = Math.max(worstExit, EXIT[r.verdict]);
      } catch (e) { console.log(`${C.yel('ERROR')}   ${d.name}: ${e.message}`); worstExit = Math.max(worstExit, 1); }
    }
  });
  if (o.json) fs.writeFileSync(o.json === true ? 'installed-report.json' : o.json, JSON.stringify(rows, null, 2));
  return worstExit;
}

function modelCmd(target) {
  let lock = null;
  if (o.lock) {
    const all = JSON.parse(fs.readFileSync(o.lock, 'utf8'));
    lock = o.key ? all[o.key] : all.weights_sha256 ? all : null;
    if (!lock) { console.error(`no entry ${o.key || '(give --key)'} in ${o.lock}`); return 3; }
  }
  const res = checkModel(target, lock);
  if (o.json) console.log(JSON.stringify(res, null, 2)); else printModel(res);
  return EXIT[res.decision];
}

function allowlistCmd({ after = null } = {}) {
  const pins = new Pins(o.pins || DEFAULT_PINS);
  const allowed = buildAllowed(pins);
  const n = Object.keys(allowed).length - 1;
  console.log(`\n${after ? 'the allowlist after this update' : 'the allowlist'}: ${n} extension(s), each at its pinned version, everything else off\n`);
  console.log(allowedBlock(allowed));
  if (!o.write) { console.log(C.dim('\nnothing written. --write merges this into ' + (o.settings || DEFAULT_SETTINGS).replace(os.homedir(), '~') + ' (backs it up first).')); return 0; }
  const res = writeAllowed(allowed, o.settings || DEFAULT_SETTINGS);
  console.log(`\n${C.grn('WRITTEN')} ${res.file.replace(os.homedir(), '~')}${res.backup ? '\n  backup: ' + res.backup.replace(os.homedir(), '~') : ''}`);
  return 0;
}

async function watchCmd() {
  const dir = o.dir || path.join(os.homedir(), '.vscode/extensions');
  if (o['print-plist']) { process.stdout.write(launchdPlist(process.execPath, path.resolve(process.argv[1]), dir)); console.error('printed only; nothing installed. Copying it to ~/Library/LaunchAgents is a standing change: do it yourself if you want it.'); return 0; }
  await watch({ dir, pins: new Pins(o.pins || DEFAULT_PINS), logFile: o.log || null, notifyOn: !o['no-notify'], once: !!o.once, timeoutS: o.timeout ? +o.timeout : 0 });
  return 0;
}

function autoupdateCmd() {
  console.log(`Check-then-pin only works if VS Code does not update extensions behind your back.
In VS Code settings (settings.json):

    "extensions.autoUpdate": false,
    "extensions.autoCheckUpdates": true

Then, when an update shows up: download the .vsix, run

    xcheck update <the-new.vsix>

and install it only if xcheck pinned it. xcheck does not change your settings.`);
  return 0;
}

async function main() {
  if (o.help || !cmd) { console.log(USAGE); return cmd ? 0 : 3; }
  const target = pos[1];
  const need = () => { if (!target) throw new Error(`xcheck ${cmd}: give a path`); return target; };
  switch (cmd) {
    case 'scan': return scanCmd(need());
    case 'update': return scanCmd(need(), { pinMode: 'update' });
    case 'pin': return scanCmd(need(), { pinMode: 'pin' });
    case 'installed': return installedCmd();
    case 'model': return modelCmd(need());
    case 'allowlist': return allowlistCmd();
    case 'watch': return watchCmd();
    case 'autoupdate': return autoupdateCmd();
    default: console.error(USAGE); return 3;
  }
}

main().then((c) => process.exit(c ?? 0), (e) => { console.error(`xcheck: ${e.message}`); process.exit(3); });
