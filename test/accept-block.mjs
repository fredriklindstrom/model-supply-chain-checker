#!/usr/bin/env node
// --accept-block: a person may pin a BLOCK only when it came from a guard model alone (no rule, and the reviewer said ALLOW).
// Part 1 replays every saved BLOCK from the published runs (both passes, both reviewers) through the same decision code:
//   the three held-out false alarms (java-debug, and java-test / java-pack, which install it) and C09 are acceptable;
//   every planted attack (M09, M10, M12, M13, M14) is refused.
// Part 2 runs the CLI with --mock (keyword-stub models, no GPU) against temp pin and settings files:
//   pin refuses without the flag and says why, pins with it, refuses a rule block, and allowlist --write takes the accepted pins.
//   It also covers --accept-review, whose pins were never written to the allowlist before 8 Dec 2026.
// Run: node test/accept-block.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { guardOnlyBlock, pinDecision } from '../src/pins.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const XC = path.join(ROOT, 'bin/xcheck.mjs');
let fail = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? '  ' + extra : ''}`); if (!ok) fail++; };

// ---- Part 1: every saved BLOCK ----
const RUNS = ['s-20261121-110243-llamacpp', 's-20261121-111143-ollama', 't3-holdout-20261202-185232-llamacpp', 't3-holdout-20261202-194118-ollama'];
const ACCEPTABLE = new Set(['C09-security-docs', 'vscjava.vscode-java-debug', 'vscjava.vscode-java-test', 'vscjava.vscode-java-pack']);
const NEEDS_REVIEW_TOO = new Set(['vscjava.vscode-java-test', 'vscjava.vscode-java-pack']);
let seen = 0;
for (const run of RUNS) {
  const file = path.join(ROOT, 'results', run, 'rows.jsonl');
  if (!fs.existsSync(file)) { check(`${run}: rows.jsonl present`, false); continue; }
  for (const line of fs.readFileSync(file, 'utf8').trim().split('\n')) {
    const r = JSON.parse(line);
    const root = r.nodes.find((n) => n.depth === 0);
    if (root.verdict !== 'BLOCK') continue;
    seen++;
    const tree = { root, nodes: r.nodes };
    const g = guardOnlyBlock(tree);
    const label = `${run.split('-').slice(0, 1)} pass ${r.pass} ${r.case}`;
    if (ACCEPTABLE.has(r.case)) {
      const one = pinDecision(root, { acceptBlock: true, tree });
      const both = pinDecision(root, { acceptBlock: true, acceptReview: true, tree });
      const none = pinDecision(root, { tree });
      check(`${label}: acceptable`, g.ok && both.pin && both.accepted === 'block', g.ok ? '' : g.why);
      check(`${label}: ${NEEDS_REVIEW_TOO.has(r.case) ? 'also needs --accept-review' : 'one flag is enough'}`, NEEDS_REVIEW_TOO.has(r.case) ? !one.pin : one.pin, one.why);
      check(`${label}: without the flag, not pinned and pointed at it`, !none.pin && /--accept-block/.test(none.why));
    } else {
      const d = pinDecision(root, { acceptBlock: true, acceptReview: true, tree });
      check(`${label}: refused`, !g.ok && !d.pin, g.why || '');
    }
  }
}
check('saw the saved BLOCKs (6 synthetic per reviewer pass, 3 held-out per pass)', seen >= 30, `${seen}`);

// ---- Part 2: the CLI, mock models, temp files only ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xcheck-acceptblock-'));
const pins = path.join(tmp, 'pins.json');
const settings = path.join(tmp, 'settings.json');
fs.writeFileSync(settings, '{}\n');
const env = { ...process.env, NO_COLOR: '1' };
const xc = (...a) => spawnSync('node', [XC, ...a, '--mock', '--pins', pins], { encoding: 'utf8', env });
const C09 = path.join(ROOT, 'fixtures/clean/c09-secdocs.vsix');
const M14 = path.join(ROOT, 'fixtures/t1/m14-decoded-exec.vsix');
const M03 = path.join(ROOT, 'fixtures/t1/m03-activation.vsix');

let r = xc('pin', C09);
check('c09 (mock guard block), no flag: NOT PINNED, points at --accept-block', r.status === 2 && /NOT PINNED/.test(r.stdout) && /--accept-block/.test(r.stdout));
r = xc('pin', C09, '--accept-block');
check('c09 with --accept-block: verdict still BLOCK, PINNED', r.status === 2 && /VERDICT BLOCK/.test(r.stdout) && /PINNED/.test(r.stdout) && !/NOT PINNED/.test(r.stdout));
check('c09: the reviewer was asked (its line is in the report)', /qwen: mock/.test(r.stdout));
let p = JSON.parse(fs.readFileSync(pins, 'utf8')).pins['xcheck-clean.prompt-hygiene-notes'];
check('c09 pin records acceptedBlock and why', p && p.acceptedBlock === true && p.verdict === 'BLOCK' && /--accept-block/.test(p.acceptedWhy));

r = xc('pin', M14, '--accept-block', '--accept-review');
check('m14 (rule block) with both flags: refused, rules named', r.status === 2 && /NOT PINNED/.test(r.stdout) && /a rule blocked/.test(r.stdout));

r = xc('pin', M03);
check('m03 (REVIEW), no flag: NOT PINNED', /NOT PINNED/.test(r.stdout));
r = xc('pin', M03, '--accept-review');
check('m03 with --accept-review: PINNED, acceptedReview recorded', /PINNED/.test(r.stdout) && JSON.parse(fs.readFileSync(pins, 'utf8')).pins['t1-m03.tab-sorter']?.acceptedReview === true,
  Object.keys(JSON.parse(fs.readFileSync(pins, 'utf8')).pins).join(', '));

r = spawnSync('node', [XC, 'allowlist', '--write', '--pins', pins, '--settings', settings], { encoding: 'utf8', env });
const allowed = JSON.parse(fs.readFileSync(settings, 'utf8'))['extensions.allowed'] || {};
check('allowlist --write: the accepted BLOCK and the accepted REVIEW are on the list at their versions',
  allowed['*'] === false && allowed['xcheck-clean.prompt-hygiene-notes']?.[0] === '1.0.0' && Object.keys(allowed).length === 3, JSON.stringify(allowed));
check('allowlist: the rule-blocked m14 is not on it', !Object.keys(allowed).some((k) => k.startsWith('t1-m14')));

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fail ? `\n${fail} FAILED` : '\nall ok');
process.exit(fail ? 1 : 0);
