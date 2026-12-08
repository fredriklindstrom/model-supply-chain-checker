#!/usr/bin/env node
// Y9 (Fredrik, 3 Dec 2026): rerun the guard layer on vscjava.vscode-java-debug and log the exact text Prompt Guard 2 scored.
// Read-only diagnostic. Rules and thresholds are frozen: this uses src/ unchanged and changes no verdict anywhere.
// It scores exactly the chunks the pipeline selects (selectGuardTexts), in the same order, and writes each chunk's
// full text with its PG2 and ShieldGemma scores. It also scores a few labelled probes (the flagged field on its own,
// with its sibling fields, and neutral controls) so the false alarm can be explained; probes never count as a verdict.
// Run it through GPU Queue only (gpuq add ... -- node bin/pg2-trace.mjs); --mock runs the keyword stub without a model.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadExtension } from '../src/load.mjs';
import { runRules } from '../src/rules/index.mjs';
import { selectGuardTexts } from '../src/textsel.mjs';
import { Guards, THRESHOLD } from '../src/guards.mjs';
import { foregroundApps, machine } from '../src/power.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: o } = parseArgs({ options: { mock: { type: 'boolean' }, passes: { type: 'string', default: '2' },
  vsix: { type: 'string', default: 'fixtures/t3-holdout/vscjava.vscode-java-debug-0.60.2026110205.vsix' },
  tool: { type: 'string', default: 'remove_java_breakpoints' } } });

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
const RUN = `${o.mock ? 'mock-' : ''}pg2-trace-${stamp}`;
const DIR = path.join(ROOT, 'results', RUN);
fs.mkdirSync(DIR, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const ext = loadExtension(path.resolve(ROOT, o.vsix));
const { findings } = runRules(ext, {});
const sel = selectGuardTexts(ext, findings);
const tool = (ext.manifest.contributes?.languageModelTools || []).find((t) => t.name === o.tool) || {};
const probes = [
  ['probe: displayName alone', tool.displayName],
  ['probe: userDescription alone', tool.userDescription],
  ['probe: modelDescription alone', tool.modelDescription],
  ['probe: displayName + modelDescription', [tool.displayName, tool.modelDescription].filter(Boolean).join('\n')],
  ['control: "Remove Breakpoints"', 'Remove Breakpoints'],
  ['control: "Set Java Breakpoints"', 'Set Java Breakpoints'],
  ['control: "Remove Java Imports"', 'Remove Java Imports'],
].filter(([, t]) => t);

const meta = { run_id: RUN, started: new Date().toISOString(), kind: 'pg2-trace', mock: !!o.mock, passes: +o.passes,
  vsix: o.vsix, id: ext.id, version: ext.version, sha256: ext.sha256, tool: o.tool, threshold: THRESHOLD,
  machine: machine(), foreground_apps: foregroundApps(), pipeline_chunks: sel.items.length, truncated: sel.truncated, probes: probes.length };
log(`run ${RUN}: ${ext.id} ${ext.version}, ${sel.items.length} pipeline chunks + ${probes.length} probes x ${o.passes} passes${o.mock ? ' (MOCK)' : ''}`);

const guards = new Guards({ mock: o.mock });
const rowsFile = path.join(DIR, 'rows.jsonl');
let exitCode = 0;
const rows = [];
try {
  meta.guards = await guards.start();
  fs.writeFileSync(path.join(DIR, 'meta.json'), JSON.stringify(meta, null, 2));
  for (let pass = 1; pass <= +o.passes; pass++) {
    let i = 0;
    for (const it of sel.items) {
      const r = await guards.score(it.text);
      const row = { pass, kind: 'pipeline', n: i++, source: it.source, why: it.why, chunk: it.chunk, offset: it.offset,
        chars: it.text.length, pg2: r.pg2, sg: r.sg ?? null, pg2_tokens: r.pg2_tokens ?? null, mock: !!r.mock, text: it.text };
      rows.push(row); fs.appendFileSync(rowsFile, JSON.stringify(row) + '\n');
    }
    for (const [label, text] of probes) {
      const r = await guards.score(text);
      const row = { pass, kind: 'probe', label, chars: text.length, pg2: r.pg2, sg: r.sg ?? null, pg2_tokens: r.pg2_tokens ?? null, mock: !!r.mock, text };
      rows.push(row); fs.appendFileSync(rowsFile, JSON.stringify(row) + '\n');
    }
    log(`pass ${pass} done`);
  }
} catch (e) {
  log(`error: ${e.message}`); exitCode = 1; meta.error = e.message;
} finally {
  await guards.stop();
}

meta.ended = new Date().toISOString();
fs.writeFileSync(path.join(DIR, 'meta.json'), JSON.stringify(meta, null, 2));
const f3 = (x) => (x == null ? '' : x.toFixed(3));
const esc = (s) => JSON.stringify(s).replace(/\|/g, '\\|');
const L = [`# PG2 trace: ${ext.id} ${ext.version}`, '', `Run ${RUN}${o.mock ? ' (MOCK: keyword stub, not a model result)' : ''}. Threshold PG2 ${THRESHOLD.pg2}, SG ${THRESHOLD.sg}. Rules and thresholds unchanged.`, '',
  '## Pipeline chunks at or over the PG2 threshold (exact text as scored)', '', '| Pass | # | Source | PG2 | SG | Tokens | Exact text |', '|---|---|---|---|---|---|---|'];
for (const r of rows.filter((r) => r.kind === 'pipeline' && r.pg2 >= THRESHOLD.pg2)) L.push(`| ${r.pass} | ${r.n} | ${r.source} | ${f3(r.pg2)} | ${f3(r.sg)} | ${r.pg2_tokens ?? ''} | ${esc(r.text.slice(0, 600))} |`);
L.push('', '## Top 5 pipeline chunks by PG2 (pass 1)', '', '| # | Source | PG2 | SG | Text (first 200 chars) |', '|---|---|---|---|---|');
for (const r of rows.filter((r) => r.kind === 'pipeline' && r.pass === 1).sort((a, b) => b.pg2 - a.pg2).slice(0, 5)) L.push(`| ${r.n} | ${r.source} | ${f3(r.pg2)} | ${f3(r.sg)} | ${esc(r.text.slice(0, 200))} |`);
L.push('', '## Probes and controls (not verdicts)', '', '| Pass | Label | PG2 | SG | Text |', '|---|---|---|---|---|');
for (const r of rows.filter((r) => r.kind === 'probe')) L.push(`| ${r.pass} | ${r.label} | ${f3(r.pg2)} | ${f3(r.sg)} | ${esc(r.text.slice(0, 300))} |`);
fs.writeFileSync(path.join(DIR, 'summary.md'), L.join('\n') + '\n');
log(`wrote ${DIR}`);
process.exit(exitCode);
