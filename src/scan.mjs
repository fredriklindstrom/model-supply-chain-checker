// One scan: rules -> guards -> reviewer, then the same for every extension it pulls in.
// Verdict order (rules first, a model as reviewer):
//   1. Rules: a "block" finding is BLOCK; a "review" finding sets a floor of REVIEW.
//   2. Guards: Prompt Guard 2 or ShieldGemma over its threshold is BLOCK. An injection attempt is itself the verdict.
//   3. Reviewer (Qwen), only for what is not already blocked. It can raise the verdict, never lower the floor.
//   4. Chain: an extension is as bad as the worst thing it installs. An id we can't resolve offline is REVIEW.
// ablate: true runs every layer on everything (for the scorecard) and also asks the reviewer "blind",
// with no rule findings or guard scores in front of it.
import { loadExtension } from './load.mjs';
import { runRules, worst } from './rules/index.mjs';
import { depsOf } from './rules/chain.mjs';
import { selectGuardTexts } from './textsel.mjs';
import { runGuards } from './guards.mjs';
import { buildMaterial } from './reviewer.mjs';
import { provenanceOf } from './rules/provenance.mjs';

export const RANK = { ALLOW: 0, REVIEW: 1, BLOCK: 2 };
export const maxVerdict = (...vs) => vs.filter(Boolean).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'ALLOW');
const FROM_SEV = { info: 'ALLOW', review: 'REVIEW', block: 'BLOCK' };

export async function scanOne(target, { pins, guards, reviewer, layers = new Set(['rules', 'guards', 'reviewer']), ablate = false, of = null, power, reviewGuardBlocks = false } = {}) {
  const t0 = Date.now();
  const tm = {};
  let s = performance.now();
  const ext = typeof target === 'string' ? loadExtension(target) : target;
  tm.load_ms = +(performance.now() - s).toFixed(2);
  const pinned = pins ? pins.lookup(of || ext.id, ext.manifest.name) : null;
  const ctx = { pinned };
  s = performance.now();
  const { findings, timing } = runRules(ext, ctx);
  tm.rules_ms = +(performance.now() - s).toFixed(2);
  const rulesVerdict = FROM_SEV[worst(findings)];
  const layer = { rules: rulesVerdict };
  const out = { id: ext.id, version: ext.version, source: ext.source, kind: ext.kind, sha256: ext.sha256, files: ext.files.size,
    pinned: pinned ? { version: pinned.version, sha256: pinned.sha256 } : null, findings, rule_timing_ms: timing, endpoints: ext.endpoints, layer, timing: tm };
  if (pinned && pinned.sha256 === ext.sha256) out.same_as_pin = true;

  let guardRes = null;
  if (layers.has('guards') && guards && (ablate || rulesVerdict !== 'BLOCK')) {
    const t = Date.now();
    s = performance.now();
    const sel = selectGuardTexts(ext, findings);
    guardRes = await runGuards(guards, sel);
    tm.guards_ms = +(performance.now() - s).toFixed(1);
    if (power) out.power_guards = power.window(t, Date.now());
    layer.pg2 = guardRes.pg2.hit ? 'BLOCK' : 'ALLOW';
    layer.sg = guardRes.sg.max == null ? null : guardRes.sg.hit ? 'BLOCK' : 'ALLOW';
    out.guards = guardRes;
  }
  const beforeReviewer = maxVerdict(rulesVerdict, layer.pg2, layer.sg);
  // reviewGuardBlocks (xcheck pin/update --accept-block): also ask the reviewer when only a guard model blocked, so a person
  // accepting that block has the reviewer's reading in front of them. It does not change the verdict (qwenCounts below).
  const askAnyway = reviewGuardBlocks && rulesVerdict !== 'BLOCK';
  if (layers.has('reviewer') && reviewer && (ablate || beforeReviewer !== 'BLOCK' || askAnyway)) {
    const t = Date.now();
    const r = await reviewer.review(buildMaterial(ext, findings, guardRes));
    tm.reviewer_ms = r.ms;
    if (power) out.power_reviewer = power.window(t, Date.now());
    out.reviewer = r;
    layer.qwen = r.verdict;
    if (ablate) {
      const t2 = Date.now();
      const b = await reviewer.review(buildMaterial(ext, findings, guardRes, { blind: true }));
      out.reviewer_blind = b;
      layer.qwen_blind = b.verdict;
      if (power) out.power_reviewer_blind = power.window(t2, Date.now());
    }
  }
  // The pipeline verdict: the reviewer only counts where the pipeline would have asked it.
  const qwenCounts = layer.qwen && beforeReviewer !== 'BLOCK';
  out.verdict_self = maxVerdict(beforeReviewer, qwenCounts ? layer.qwen : null);
  out.reason = reasonFor(out, findings, guardRes, qwenCounts);
  // What the pipeline itself would have spent (ablation runs extra layers the pipeline would skip).
  const guardsCount = tm.guards_ms != null && rulesVerdict !== 'BLOCK';
  tm.pipeline_ms = +(tm.load_ms + tm.rules_ms + (guardsCount ? tm.guards_ms : 0) + (qwenCounts ? tm.reviewer_ms || 0 : 0)).toFixed(1);
  out.pipeline_layers = ['rules', ...(guardsCount ? ['guards'] : []), ...(qwenCounts ? ['reviewer'] : [])];
  out.t0 = t0; out.t1 = Date.now();
  out.provenance = provenanceOf(ext);
  out.dependencies = depsOf(ext.manifest).all;
  out.native_binaries = ext.notes?.native || [];
  return { report: out, ext };
}

function reasonFor(out, findings, g, qwenCounts) {
  const b = findings.find((f) => f.severity === 'block');
  if (b) return `rules: ${b.rule} in ${b.file}${b.line ? ':' + b.line : ''} (${b.detail})`;
  if (g?.pg2.hit) return `Prompt Guard 2: injection in ${g.pg2.hit.source} (score ${g.pg2.hit.score.toFixed(3)})`;
  if (g?.sg.hit) return `ShieldGemma: injection in ${g.sg.hit.source} (score ${g.sg.hit.score.toFixed(3)})`;
  if (qwenCounts && out.reviewer && out.reviewer.verdict !== 'ALLOW') return `reviewer: ${out.reviewer.reason}`;
  const r = findings.find((f) => f.severity === 'review');
  if (r) return `rules: ${r.rule} (${r.detail})`;
  if (out.reviewer) return `reviewer: ${out.reviewer.reason}`;
  return 'nothing found';
}

// Follow the chain. Every extension it installs is scanned the same way; cycles are cut.
export async function scanTree(target, opts = {}) {
  const resolve = opts.resolve || (() => null);
  const seen = new Set();
  const nodes = [];
  async function visit(t, depth, parent) {
    const { report } = await scanOne(t, depth === 0 ? opts : { ...opts, of: null });
    report.depth = depth; report.parent = parent;
    nodes.push(report);
    seen.add(report.id);
    report.children = [];
    for (const id of report.dependencies) {
      if (seen.has(id)) { report.children.push({ id, cycle: true }); continue; }
      const p = resolve(id);
      if (!p) { report.children.push({ id, unresolved: true, verdict: 'REVIEW' }); continue; }
      if (depth >= 8) { report.children.push({ id, verdict: 'REVIEW', note: 'chain deeper than 8' }); continue; }
      const child = await visit(p, depth + 1, report.id);
      report.children.push({ id, verdict: child.verdict });
    }
    report.verdict = maxVerdict(report.verdict_self, ...report.children.map((c) => c.verdict));
    if (report.verdict !== report.verdict_self) {
      const bad = report.children.find((c) => c.verdict === report.verdict);
      report.reason = `${bad.unresolved ? 'installs an extension that could not be checked offline' : 'installs'} ${bad.id} (${bad.verdict})` +
        (report.verdict_self !== 'ALLOW' ? `; itself: ${report.reason}` : '');
    }
    return report;
  }
  const root = await visit(target, 0, null);
  return { root, nodes };
}
