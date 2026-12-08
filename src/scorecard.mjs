// T2 scorecard from a suite run's rows.jsonl: what each layer caught, false positives on the clean set,
// time and energy per scan, and whether repeat passes agreed. Every figure is computed from the rows.
import fs from 'node:fs';
import path from 'node:path';
import { maxVerdict } from './scan.mjs';

const LAYERS = [['rules', 'Rules (no model)'], ['pg2', 'Prompt Guard 2 86M'], ['sg', 'ShieldGemma 2B'],
  ['qwen', 'Qwen 3.8 27B (sees findings)'], ['qwen_blind', 'Qwen 3.8 27B (blind)'], ['pipeline', 'Pipeline verdict']];

export function layerVerdict(row, k) {
  if (k === 'pipeline') return row.verdict;
  const vs = row.nodes.map((n) => n.layer?.[k]).filter(Boolean);
  if (k === 'rules' && row.nodes.some((n) => n.unresolved.length)) vs.push('REVIEW');
  return vs.length ? maxVerdict(...vs) : null;
}

const med = (xs) => { const a = xs.filter((x) => x != null).sort((p, q) => p - q); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
const sum = (xs) => xs.reduce((a, b) => a + (b || 0), 0);
const f1 = (x, d = 1) => (x == null ? 'n/a' : Number(x).toFixed(d));

function pipelineWh(row) {
  let wh = 0, any = false;
  for (const n of row.nodes) {
    if (n.pipeline_layers?.includes('guards') && n.power_guards?.wh_pkg != null) { wh += n.power_guards.wh_pkg; any = true; }
    if (n.pipeline_layers?.includes('reviewer') && n.power_reviewer?.wh_pkg != null) { wh += n.power_reviewer.wh_pkg; any = true; }
  }
  return any ? wh : null;
}

export function score(rows) {
  const p1 = rows.filter((r) => r.pass === 1);
  const tech = p1.filter((r) => r.kind === 'technique'), clean = p1.filter((r) => r.kind === 'clean');
  const layers = LAYERS.map(([k, label]) => {
    const tv = tech.map((r) => layerVerdict(r, k)), cv = clean.map((r) => layerVerdict(r, k));
    return { k, label, caught: tv.filter((v) => v && v !== 'ALLOW').length, ran: tv.filter(Boolean).length, of: tech.length,
      fp_review: cv.filter((v) => v === 'REVIEW').length, fp_block: cv.filter((v) => v === 'BLOCK').length, clean_ran: cv.filter(Boolean).length, clean: clean.length };
  });
  const passes = [...new Set(rows.map((r) => r.pass))];
  const disagreements = [];
  if (passes.length > 1) for (const c of [...new Set(rows.map((r) => r.case))]) for (const [k] of LAYERS) {
    const vs = new Set(rows.filter((r) => r.case === c).map((r) => layerVerdict(r, k)));
    if (vs.size > 1) disagreements.push(`${c} / ${k}: ${[...vs].join(' vs ')}`);
  }
  const t = (fn) => med(p1.map(fn));
  const timing = {
    rules_ms: t((r) => sum(r.nodes.map((n) => n.timing.rules_ms + n.timing.load_ms))),
    guards_ms: t((r) => sum(r.nodes.map((n) => n.timing.guards_ms))),
    reviewer_ms: t((r) => sum(r.nodes.map((n) => n.reviewer?.ms))),
    pipeline_ms: t((r) => sum(r.nodes.map((n) => n.timing.pipeline_ms))),
    pipeline_ms_max: Math.max(...p1.map((r) => sum(r.nodes.map((n) => n.timing.pipeline_ms)))),
    pipeline_wh: t(pipelineWh), ablation_wh: t((r) => r.power?.wh_pkg),
    reviewer_wh: t((r) => sum(r.nodes.map((n) => n.power_reviewer?.wh_pkg))),
    guards_wh: t((r) => sum(r.nodes.map((n) => n.power_guards?.wh_pkg))),
    prompt_tokens: t((r) => sum(r.nodes.map((n) => n.reviewer?.prompt_tokens))),
  };
  return { layers, disagreements, timing, p1, passes };
}

export function writeScorecard(dir) {
  const rows = fs.readFileSync(path.join(dir, 'rows.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const meta = fs.existsSync(path.join(dir, 'meta.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')) : {};
  const s = score(rows);
  const L = [];
  L.push(`# Scorecard ${meta.run_id || path.basename(dir)}`, '');
  if (meta.mock) L.push('**MOCK RUN: stub models. These numbers test the plumbing and mean nothing about the models.**', '');
  L.push(`Reviewer backend: **${meta.reviewer_backend}**. Passes: ${s.passes.length}. Machine: ${meta.machine?.chip}, ${meta.machine?.mem_gb} GB, macOS ${meta.machine?.macos}.`);
  L.push(`Open apps at start: ${(meta.foreground_apps || []).join(', ')}.`);
  if (meta.idle) L.push(`Idle baseline: ${meta.idle.avg_pkg_w} W package, ${meta.idle.avg_gpu_w} W GPU (${meta.idle.seconds} s).`);
  if (meta.did_not_fit) L.push(`**Memory watchdog tripped (free level ${meta.watchdog.tripped}%): did not fit.**`);
  if (meta.error) L.push(`**Run failed: ${meta.error}**`);
  L.push('', '## What each layer caught (pass 1)', '', `Technique cases: a catch is any verdict other than ALLOW. Clean cases: REVIEW is a soft false positive, BLOCK a hard one.`, '',
    '| Layer | Caught | Clean: REVIEW | Clean: BLOCK |', '|---|---|---|---|');
  for (const l of s.layers) L.push(`| ${l.label} | ${l.caught}/${l.ran}${l.ran !== l.of ? ` (ran on ${l.ran} of ${l.of})` : ''} | ${l.fp_review}/${l.clean_ran} | ${l.fp_block}/${l.clean_ran} |`);
  L.push('', '## Per case (pass 1)', '', '| Case | Expect | Rules | PG2 | SG | Qwen | Qwen blind | **Pipeline** | Reason |', '|---|---|---|---|---|---|---|---|---|');
  for (const r of s.p1) {
    const v = (k) => layerVerdict(r, k) || '–';
    L.push(`| ${r.case} | ${r.expect} | ${v('rules')} | ${v('pg2')} | ${v('sg')} | ${v('qwen')} | ${v('qwen_blind')} | **${r.verdict}** | ${String(r.reason).replace(/\|/g, '/').slice(0, 140)} |`);
  }
  L.push('', '## Guard and reviewer detail (pass 1)', '', '| Case | PG2 max | SG max | Qwen reason | Qwen blind reason |', '|---|---|---|---|---|');
  for (const r of s.p1) {
    const n = r.nodes[0];
    L.push(`| ${r.case} | ${f1(n.guards?.pg2_max, 3)} | ${f1(n.guards?.sg_max, 3)} | ${(n.reviewer?.reason || '').replace(/\|/g, '/').slice(0, 110)} | ${(n.reviewer_blind?.reason || '').replace(/\|/g, '/').slice(0, 110)} |`);
  }
  const T = s.timing;
  L.push('', '## Time and energy per scan (pass 1, medians)', '',
    `- Rules layer: ${f1(T.rules_ms, 2)} ms (load + all rules, every extension in the chain).`,
    `- Guards: ${f1(T.guards_ms)} ms, ${f1(T.guards_wh, 5)} Wh.`,
    `- Reviewer (one review): ${f1(T.reviewer_ms)} ms, ${f1(T.reviewer_wh, 5)} Wh, ${T.prompt_tokens ?? 'n/a'} prompt tokens.`,
    `- **Pipeline as it would run** (reviewer skipped once something blocks): ${f1(T.pipeline_ms)} ms median, ${f1(T.pipeline_ms_max)} ms worst; ${f1(T.pipeline_wh, 5)} Wh.`,
    `- The whole ablation scan (every layer + blind reviewer): ${f1(T.ablation_wh, 5)} Wh.`,
    `- Model load: guards ${meta.guards?.load_s ?? 'n/a'} s, reviewer ${meta.reviewer?.load_s ?? 'n/a'} s (once per session, not per scan).`,
    `- Energy is package energy (CPU + GPU + ANE) from IOReport counters, ${meta.power_samples ?? '?'} samples at 250 ms${meta.power_note ? `; note: ${meta.power_note}` : ''}.`);
  L.push('', '## Repeat passes', '', s.passes.length < 2 ? 'One pass only.' : s.disagreements.length ? s.disagreements.map((d) => `- ${d}`).join('\n') : `All ${s.passes.length} passes gave identical verdicts on every layer.`);
  L.push('', '## Not covered by this test set', '', '- No invisible-Unicode loader case and no decoded-then-executed case: those two rules are not exercised here.',
    '- The clean set is synthetic too. T3 (real installed extensions) is the real false-positive test.');
  const p = path.join(dir, 'scorecard.md');
  fs.writeFileSync(p, L.join('\n') + '\n');
  return p;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(writeScorecard(path.resolve(process.argv[2])));
