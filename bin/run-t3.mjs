#!/usr/bin/env node
// T3 / F5: scan every real extension in fixtures/t3 (downloaded .vsix files, never installed) with the full pipeline.
// Run it through GPU Queue (gpuq add ... -- node bin/run-t3.mjs --reviewer llamacpp), never directly (except --mock).
// Modelled on run-suite.mjs. There is no "expected" verdict here: this is the false-positive test on real packages.
// Rows go to results/<run-id>/rows.jsonl and results/runs.jsonl; summary.md is written at the end.
// Pins go to results/<run-id>/pins/ only. Nothing is written to ~/.xcheck/pins.json until Fredrik has read the findings.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { scanTree } from '../src/scan.mjs';
import { makeResolver } from '../src/rules/chain.mjs';
import { Pins } from '../src/pins.mjs';
import { Guards } from '../src/guards.mjs';
import { Reviewer } from '../src/reviewer.mjs';
import { PowerSampler, Watchdog, foregroundApps, machine } from '../src/power.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: o } = parseArgs({ options: { reviewer: { type: 'string', default: 'llamacpp' }, passes: { type: 'string', default: '2' },
  mock: { type: 'boolean' }, idle: { type: 'string', default: '30' }, only: { type: 'string' }, set: { type: 'string', default: 't3' } } });

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
const RUN = `${o.mock ? 'mock-' : ''}${o.set === 't3' ? 't3' : 't3-holdout'}${o.only ? '-only' : ''}-${stamp}-${o.reviewer}`;
const DIR = path.join(ROOT, 'results', RUN);
fs.mkdirSync(path.join(DIR, 'pins'), { recursive: true });
const rowsFile = path.join(DIR, 'rows.jsonl');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const T3 = path.join(ROOT, 'fixtures', o.set); // 't3' or 't3-holdout' (F5b, 26 Nov 2026)
const T3_ALL = [path.join(ROOT, 'fixtures', 't3'), path.join(ROOT, 'fixtures', 't3-holdout')];
let sources = JSON.parse(fs.readFileSync(path.join(T3, 'sources.json'), 'utf8'));
if (o.only) sources = sources.filter((s) => o.only.split(',').includes(s.id));
const resolve = makeResolver(T3_ALL);

const power = new PowerSampler().start();
let tripped = null;
const dog = new Watchdog({ onTrip: (l) => { tripped = l; log(`memory watchdog: free level ${l}% — stopping (did not fit)`); } }).start();
const meta = { run_id: RUN, started: new Date().toISOString(), kind: 't3-real-extensions', mock: !!o.mock, reviewer_backend: o.reviewer, passes: +o.passes,
  machine: machine(), foreground_apps: foregroundApps(), extensions: sources.length,
  sources: sources.map((s) => ({ id: s.id, version: s.version, platform: s.platform, bytes: s.bytes, sha256: s.sha256 })) };
log(`run ${RUN}: ${sources.length} extensions x ${o.passes} passes, reviewer ${o.reviewer}${o.mock ? ' (MOCK)' : ''}`);
log(`open apps: ${meta.foreground_apps.join(', ')}`);

const idleS = o.mock ? 0 : +o.idle;
if (idleS) { const t = Date.now(); await new Promise((r) => setTimeout(r, idleS * 1000)); meta.idle = power.window(t, Date.now()); log(`idle baseline: ${meta.idle.avg_pkg_w} W package`); }

const guards = new Guards({ mock: o.mock });
const reviewer = new Reviewer({ mock: o.mock, backend: o.reviewer });
let exitCode = 0;
const rows = [];
try {
  let t = Date.now();
  meta.guards = await guards.start(); meta.guards_load = power.window(t, Date.now());
  log(`guards ready (${meta.guards.load_s ?? 0}s)`);
  t = Date.now();
  meta.reviewer = await reviewer.start(); meta.reviewer_load = power.window(t, Date.now());
  log(`reviewer ready (${meta.reviewer.load_s ?? 0}s)`);
  fs.writeFileSync(path.join(DIR, 'meta.json'), JSON.stringify(meta, null, 2));

  for (let pass = 1; pass <= +o.passes && tripped == null; pass++) {
    const pins = new Pins(path.join(DIR, 'pins', `t3-p${pass}.json`));
    for (const s of sources) {
      if (tripped != null) break;
      const t0 = Date.now();
      let tree;
      try {
        tree = await scanTree(path.join(T3, s.file), { pins, resolve, guards, reviewer, ablate: true, power,
          layers: new Set(['rules', 'guards', 'reviewer']) });
      } catch (e) {
        // The loader refuses what it cannot read safely (e.g. a single file over the size cap). That is a result, not a crash:
        // record it as REFUSED with the loader's own message and carry on with the rest.
        const t1 = Date.now();
        const row = { run_id: RUN, pass, case: s.id, kind: 'real', version: s.version, platform: s.platform, bytes: s.bytes, mock: !!o.mock,
          reviewer_backend: o.reviewer, verdict: 'REFUSED', reason: `scanner could not load it: ${e.message}`, wall_ms: t1 - t0, power: power.window(t0, t1), nodes: [] };
        rows.push(row);
        fs.appendFileSync(rowsFile, JSON.stringify(row) + '\n');
        fs.appendFileSync(path.join(ROOT, 'results/runs.jsonl'), JSON.stringify(row) + '\n');
        log(`p${pass} ${s.id.padEnd(44)} REFUSED ${e.message}`);
        continue;
      }
      const t1 = Date.now();
      const row = { run_id: RUN, pass, case: s.id, kind: 'real', version: s.version, platform: s.platform, bytes: s.bytes, mock: !!o.mock,
        reviewer_backend: o.reviewer, verdict: tree.root.verdict, reason: tree.root.reason, wall_ms: t1 - t0, power: power.window(t0, t1),
        nodes: tree.nodes.map(slim) };
      rows.push(row);
      fs.appendFileSync(rowsFile, JSON.stringify(row) + '\n');
      fs.appendFileSync(path.join(ROOT, 'results/runs.jsonl'), JSON.stringify(row) + '\n');
      log(`p${pass} ${s.id.padEnd(44)} ${row.verdict.padEnd(6)} ${row.wall_ms} ms`);
      // Pin ALLOW only, in this run's own pin file (F5 step 3). REVIEW/BLOCK are never pinned here.
      if (tree.root.verdict === 'ALLOW') { try { pins.pin(tree.root, `t3 scan ${RUN}`); } catch (e) { log(`pin failed for ${s.id}: ${e.message}`); } }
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
writeSummary();
process.exit(exitCode);

function writeSummary() {
  const L = [`# T3 real-extension scan: ${RUN}`, '', `Reviewer ${o.reviewer}${o.mock ? ' (MOCK)' : ''}, ${sources.length} extensions, ${o.passes} passes. Never installed. Pins in this run's own folder only.`, '',
    '| Pass | Extension | Version | Verdict | Wall ms | Wh | Reason |', '|---|---|---|---|---|---|---|'];
  for (const r of rows) L.push(`| ${r.pass} | ${r.case} | ${r.version} | ${r.verdict} | ${r.wall_ms} | ${r.power?.wh ?? ''} | ${String(r.reason || '').replace(/\|/g, '/').slice(0, 140)} |`);
  const by = {};
  for (const r of rows) (by[r.pass] ||= {})[r.verdict] = ((by[r.pass] || {})[r.verdict] || 0) + 1;
  L.push('', '## Verdict counts per pass', '```', JSON.stringify(by, null, 2), '```', '',
    'Any REVIEW or BLOCK on a real extension goes to Fredrik to read before anything is written about it.');
  fs.writeFileSync(path.join(DIR, 'summary.md'), L.join('\n') + '\n');
  log(`summary: ${path.relative(ROOT, path.join(DIR, 'summary.md'))}`);
}

function slim(n) {
  return { id: n.id, version: n.version, depth: n.depth, native_binaries: n.native_binaries || [], verdict: n.verdict, verdict_self: n.verdict_self, layer: n.layer,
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
