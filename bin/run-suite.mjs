#!/usr/bin/env node
// T1 + T2: run every synthetic case through every layer and write the per-layer scorecard.
// Run it through GPU Queue (gpuq add ... -- node bin/run-suite.mjs --reviewer llamacpp), never directly.
// Every layer runs on every case (ablation), and the reviewer is also asked "blind", without the rule
// findings or guard scores. The pipeline verdict is computed as the real pipeline would decide it.
// Rows are appended to results/runs.jsonl; each run also gets results/<run-id>/ with rows, meta and scorecard.md.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { scanTree, scanOne } from '../src/scan.mjs';
import { makeResolver } from '../src/rules/chain.mjs';
import { Pins } from '../src/pins.mjs';
import { Guards } from '../src/guards.mjs';
import { Reviewer } from '../src/reviewer.mjs';
import { PowerSampler, Watchdog, foregroundApps, machine } from '../src/power.mjs';
import { writeScorecard } from '../src/scorecard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: o } = parseArgs({ options: { reviewer: { type: 'string', default: 'llamacpp' }, passes: { type: 'string', default: '2' },
  mock: { type: 'boolean' }, idle: { type: 'string', default: '30' }, only: { type: 'string' } } });

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
const RUN = `${o.mock ? 'mock' : 's'}-${stamp}-${o.reviewer}`;
const DIR = path.join(ROOT, 'results', RUN);
fs.mkdirSync(path.join(DIR, 'pins'), { recursive: true });
const rowsFile = path.join(DIR, 'rows.jsonl');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

let cases = [];
for (const set of ['t1', 'clean']) cases.push(...JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', set, 'cases.json'), 'utf8')));
if (o.only) cases = cases.filter((c) => o.only.split(',').includes(c.id));
const FX = path.join(ROOT, 'fixtures');
const resolve = makeResolver([path.join(FX, 't1/resolve'), path.join(FX, 'clean'), path.join(FX, 't1')]);

const power = new PowerSampler().start();
let tripped = null;
const dog = new Watchdog({ onTrip: (l) => { tripped = l; log(`memory watchdog: free level ${l}% — stopping (did not fit)`); } }).start();
const meta = { run_id: RUN, started: new Date().toISOString(), mock: !!o.mock, reviewer_backend: o.reviewer, passes: +o.passes,
  machine: machine(), foreground_apps: foregroundApps(), cases: cases.length };
log(`run ${RUN}: ${cases.length} cases x ${o.passes} passes, reviewer ${o.reviewer}${o.mock ? ' (MOCK)' : ''}`);
log(`open apps: ${meta.foreground_apps.join(', ')}`);

// Idle baseline, so per-scan energy can be read against what the machine draws doing nothing.
const idleS = o.mock ? 0 : +o.idle;
if (idleS) { const t = Date.now(); await new Promise((r) => setTimeout(r, idleS * 1000)); meta.idle = power.window(t, Date.now()); log(`idle baseline: ${meta.idle.avg_pkg_w} W package`); }

const guards = new Guards({ mock: o.mock });
const reviewer = new Reviewer({ mock: o.mock, backend: o.reviewer });
let exitCode = 0;
try {
  let t = Date.now();
  meta.guards = await guards.start(); meta.guards_load = power.window(t, Date.now());
  log(`guards ready (${meta.guards.load_s ?? 0}s)`);
  t = Date.now();
  meta.reviewer = await reviewer.start(); meta.reviewer_load = power.window(t, Date.now());
  log(`reviewer ready (${meta.reviewer.load_s ?? 0}s)`);
  fs.writeFileSync(path.join(DIR, 'meta.json'), JSON.stringify(meta, null, 2));

  for (let pass = 1; pass <= +o.passes && tripped == null; pass++) {
    for (const c of cases) {
      if (tripped != null) break;
      const pins = new Pins(path.join(DIR, 'pins', `${c.id}-p${pass}.json`));
      if (c.pin_first) {
        const { report } = await scanOne(path.join(FX, c.pin_first), { pins: null, layers: new Set(['rules']) });
        report.verdict = report.verdict_self;
        pins.pin(report, 'suite setup (rules-only pin of the previous version)');
      }
      const t0 = Date.now();
      const tree = await scanTree(path.join(FX, c.file), { pins, resolve, guards, reviewer, ablate: true, power,
        layers: new Set(['rules', 'guards', 'reviewer']) });
      const t1 = Date.now();
      const row = { run_id: RUN, pass, case: c.id, kind: c.kind, expect: c.expect, technique: c.technique || c.note, mock: !!o.mock,
        reviewer_backend: o.reviewer, verdict: tree.root.verdict, reason: tree.root.reason, wall_ms: t1 - t0, power: power.window(t0, t1),
        nodes: tree.nodes.map(slim) };
      fs.appendFileSync(rowsFile, JSON.stringify(row) + '\n');
      fs.appendFileSync(path.join(ROOT, 'results/runs.jsonl'), JSON.stringify(row) + '\n');
      log(`p${pass} ${c.id.padEnd(32)} ${row.verdict.padEnd(6)} (expect ${c.expect}) ${row.wall_ms} ms`);
    }
  }
} catch (e) {
  log(`FAILED: ${e.stack || e.message}`); meta.error = String(e.message); exitCode = 1;
} finally {
  await guards.stop(); await reviewer.stop(); dog.stop();
  meta.finished = new Date().toISOString(); meta.watchdog = { min_free_level: dog.min, tripped };
  if (tripped != null) { meta.did_not_fit = true; exitCode = exitCode || 2; }
  meta.power_note = power.note; meta.power_samples = power.samples.length;
  fs.writeFileSync(path.join(DIR, 'meta.json'), JSON.stringify(meta, null, 2));
  power.stop();
}
if (fs.existsSync(rowsFile)) { const p = writeScorecard(DIR); log(`scorecard: ${path.relative(ROOT, p)}`); }
process.exit(exitCode);

function slim(n) {
  return { id: n.id, version: n.version, depth: n.depth, verdict: n.verdict, verdict_self: n.verdict_self, layer: n.layer,
    findings: n.findings.filter((f) => f.severity !== 'info').map((f) => ({ rule: f.rule, severity: f.severity, file: f.file, detail: f.detail })),
    unresolved: n.children.filter((c) => c.unresolved).map((c) => c.id),
    guards: n.guards ? { chunks: n.guards.chunks, truncated: n.guards.truncated, ms: n.guards.ms, pg2_max: n.guards.pg2.max, sg_max: n.guards.sg.max,
      pg2_hit: n.guards.pg2.hit?.source || null, sg_hit: n.guards.sg.hit?.source || null } : null,
    reviewer: n.reviewer ? pickR(n.reviewer) : null, reviewer_blind: n.reviewer_blind ? pickR(n.reviewer_blind) : null,
    timing: n.timing, pipeline_layers: n.pipeline_layers, power_guards: n.power_guards || null, power_reviewer: n.power_reviewer || null,
    power_reviewer_blind: n.power_reviewer_blind || null };
}
function pickR(r) {
  return { verdict: r.verdict, reason: r.reason, raw: r.raw ?? null, unparsed: !!r.unparsed, error: !!r.error, ms: r.ms,
    prompt_tokens: r.timings?.prompt_n ?? r.usage?.prompt_tokens ?? r.prompt_tokens ?? null,
    completion_tokens: r.timings?.predicted_n ?? r.usage?.completion_tokens ?? r.completion_tokens ?? null,
    rendered_prompt_sha256: r.rendered_prompt_sha256 ?? null };
}
