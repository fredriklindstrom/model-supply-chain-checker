// Check, then pin. A pin records what a version looked like when it was checked: hash, publisher, repository,
// network hosts and the extensions it installs. The next version is compared with it BEFORE it is pinned,
// so "new host", "new publisher" and "new dependency" mean "new since the version you trusted".
// Auto-update must be off for this to mean anything (see `xcheck autoupdate`).
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_PINS = process.env.XCHECK_PINS || path.join(process.env.HOME, '.xcheck/pins.json');

export class Pins {
  constructor(file = DEFAULT_PINS) {
    this.file = file;
    this.data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { _format: 1, pins: {} };
  }

  // By id; failing that, by extension name under another publisher (resurrected or transferred extensions).
  lookup(id, name) {
    if (this.data.pins[id]) return this.data.pins[id];
    if (!name) return null;
    const n = String(name).toLowerCase();
    const hits = Object.values(this.data.pins).filter((p) => p.id.split('.').slice(1).join('.') === n);
    return hits.length === 1 ? { ...hits[0], matchedByName: true } : null;
  }

  // decision: what pinDecision() returned. A REVIEW or a BLOCK pinned by a person is marked as such, so the allowlist
  // takes it and anyone reading the pin file can see it was accepted, not passed.
  pin(report, by = 'xcheck', decision = null) {
    const rec = { id: report.id, version: report.version, sha256: report.sha256, publisher: report.provenance.publisher,
      repository: report.provenance.repository, author: report.provenance.author, endpoints: report.endpoints || [],
      dependencies: report.dependencies || [], verdict: report.verdict, reason: report.reason, pinnedAt: new Date().toISOString(), by };
    if (decision?.accepted === 'review') rec.acceptedReview = true;
    if (decision?.accepted === 'block') { rec.acceptedBlock = true; rec.acceptedBlockNodes = decision.nodes; }
    if (decision?.accepted) rec.acceptedWhy = decision.why;
    const prev = this.data.pins[report.id];
    if (prev) rec.history = [...(prev.history || []), { version: prev.version, sha256: prev.sha256, pinnedAt: prev.pinnedAt }].slice(-20);
    this.data.pins[report.id] = rec;
    this.save();
    return rec;
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}

// The decision for an update: pin only what passed, or what a person has looked at and accepted.
//   --accept-review pins a REVIEW.
//   --accept-block pins a BLOCK only when no rule and no reviewer said BLOCK anywhere in the chain: the block came from a
//   guard model alone (Prompt Guard 2 or ShieldGemma over its threshold), directly or passed up by the chain rule. That is the
//   false-alarm shape the 15 Dec held-out test found (java-debug: one tool name scored 0.609). The reviewer must have looked
//   at every guard-blocked extension and said ALLOW (xcheck runs it on them when --accept-block is given). A rule block is
//   never acceptable here. Checked against every saved BLOCK (test/accept-block.mjs): the planted injections stay refused.
//   Nothing about the verdict changes: the scan still says BLOCK; the pin records that a person accepted it.
export function pinDecision(report, { acceptReview = false, acceptBlock = false, tree = null } = {}) {
  if (report.verdict === 'ALLOW') return { pin: true, why: 'passed every layer' };
  if (report.verdict === 'REVIEW' && acceptReview) return { pin: true, accepted: 'review', why: 'REVIEW accepted by the user (--accept-review)' };
  if (report.verdict === 'REVIEW') return { pin: false, why: 'needs a person: re-run with --accept-review once you have looked' };
  const t = tree || { root: report, nodes: [report] };
  if (!acceptBlock) {
    // Without the flag the reviewer was not asked about a guard-blocked extension, so the hint checks only the rest.
    const h = guardOnlyBlock(t, { needReviewer: false });
    return { pin: false, why: 'blocked: the pinned version stays' +
      (h.ok ? `. The block comes from a guard model alone (${h.nodes.join(', ')}): if you have read why and think it is a false alarm, re-run with --accept-block (the reviewer is asked first)` : '') };
  }
  const g = guardOnlyBlock(t);
  if (!g.ok) return { pin: false, why: `blocked, and --accept-block does not cover it: ${g.why}` };
  if (g.residual === 'REVIEW' && !acceptReview) return { pin: false, why: `the guard block can be accepted, but without it this is still REVIEW (${g.residualWhy}): add --accept-review once you have looked` };
  return { pin: true, accepted: 'block', nodes: g.nodes, why: `BLOCK by a guard model alone, accepted by the user (--accept-block): ${g.nodes.join(', ')}` +
    (g.residual === 'REVIEW' ? '; REVIEW accepted too (--accept-review)' : '') };
}

const RANK = { ALLOW: 0, REVIEW: 1, BLOCK: 2 };
const worse = (a, b) => (RANK[b] > RANK[a] ? b : a);

// Is every BLOCK in this tree a guard-model block, with the rules and the reviewer not saying BLOCK?
// Works on a live scanTree() result and on the nodes saved in a run's rows.jsonl.
export function guardOnlyBlock(tree, { needReviewer = true } = {}) {
  const nodes = tree.nodes || [tree.root];
  const blocked = nodes.filter((n) => n.verdict_self === 'BLOCK');
  if (!blocked.length) return { ok: false, why: 'no extension in the chain is blocked on its own (a chain block with nothing behind it)' };
  for (const n of blocked) {
    const L = n.layer || {};
    if (L.rules === 'BLOCK') return { ok: false, why: `a rule blocked ${n.id} (${n.reason || 'see the report'})` };
    if (L.pg2 !== 'BLOCK' && L.sg !== 'BLOCK') return { ok: false, why: `${n.id} was not blocked by a guard model` };
    if (!L.qwen && !needReviewer) continue;
    if (!L.qwen) return { ok: false, why: `the reviewer did not look at ${n.id}: run with the reviewer layer` };
    if (L.qwen !== 'ALLOW') return { ok: false, why: `the reviewer said ${L.qwen} for ${n.id}, not ALLOW: a guard hit the reviewer also doubts is not a false alarm to wave through` };
  }
  // What the chain would be without the guard blocks: rules and reviewer everywhere, and anything not checked offline.
  let residual = 'ALLOW'; const notes = [];
  for (const n of nodes) {
    const L = n.layer || {};
    for (const [who, v] of [['rules', L.rules], ['reviewer', L.qwen]]) if (v && v !== 'ALLOW') { residual = worse(residual, v); notes.push(`${n.id}: ${who} ${v}`); }
    const unresolved = (n.children || []).filter((c) => c.unresolved).map((c) => c.id).concat(Array.isArray(n.unresolved) ? n.unresolved : []);
    if (unresolved.length) { residual = worse(residual, 'REVIEW'); notes.push(`${n.id}: not checked offline: ${unresolved.join(', ')}`); }
  }
  if (residual === 'BLOCK') return { ok: false, why: `a rule or the reviewer blocks the chain (${notes.join('; ')})` };
  return { ok: true, nodes: blocked.map((n) => n.id), residual, residualWhy: notes.join('; ') };
}
