#!/usr/bin/env node
// Replay a LOGGED scan in xcheck's own terminal format, for the episode's screen recordings (F9,
// 3 Dec 2026). Nothing is scanned and no model runs: every verdict, score and reason comes from a
// run's rows.jsonl, printed with the same printer xcheck uses (src/report.mjs). Timing is compressed
// (--step seconds between items); the real wall times stay in the logs.
//
//   node bin/replay.mjs scan  <run> <case> [--pass 1]                 one extension, as `xcheck scan` prints it
//   node bin/replay.mjs list  <run> [--merge <run> ...] [--pass 1]    many, as `xcheck installed` prints them, + a count
//   node bin/replay.mjs review <run> [--merge <run> ...] [--pass 1]   the REVIEW verdicts, grouped by reason
//
// <run> is a folder under results/ (e.g. t3-20261122-002330-llamacpp). --merge: a later run whose
// cases replace the same cases in the first (the 2 Dec cpptools rescan).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { printTree, paint, C } from '../src/report.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const many = (k) => argv.flatMap((a, i) => (a === k ? [argv[i + 1]] : []));
const [mode, run, kase] = argv;
const pass = Number(opt('--pass', 1));
const step = Number(opt('--step', mode === 'list' ? 0.5 : 0.25));
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

const rowsOf = (r) => fs.readFileSync(path.join(ROOT, 'results', r, 'rows.jsonl'), 'utf8').trim().split('\n')
  .map((l) => JSON.parse(l)).filter((x) => x.pass === pass);
function merged() {
  const order = []; const byCase = new Map();
  for (const x of rowsOf(run)) { if (!byCase.has(x.case)) order.push(x.case); byCase.set(x.case, x); }
  for (const m of many('--merge')) for (const x of rowsOf(m)) { if (!byCase.has(x.case)) order.push(x.case); byCase.set(x.case, x); }
  return order.map((c) => byCase.get(c));
}
const runs = [run, ...many('--merge')].join(' + ');

// A logged row back into the tree shape printTree expects.
function tree(row) {
  return {
    nodes: row.nodes.map((n) => ({
      ...n,
      findings: n.findings || [],
      guards: { pg2: { max: n.guards?.pg2_max ?? null }, sg: { max: n.guards?.sg_max ?? null } },
      reviewer: n.reviewer && !n.reviewer.error ? n.reviewer : null,
      children: (n.unresolved || []).map((u) => ({ id: typeof u === 'string' ? u : u.id, unresolved: true })),
    })),
    root: { verdict: row.verdict, id: row.nodes?.[0]?.id ?? row.case, version: row.version ?? row.nodes?.[0]?.version, reason: row.reason },
  };
}

if (mode === 'scan') {
  const row = rowsOf(run).find((x) => x.case === kase);
  if (!row) { console.error(`no case ${kase} in ${run} pass ${pass}`); process.exit(3); }
  console.log(C.dim(`replay of logged run ${run}, pass ${pass}`));
  await sleep(step);
  printTree(tree(row));
  process.exit({ ALLOW: 0, REVIEW: 1, BLOCK: 2 }[row.verdict] ?? 3);
} else if (mode === 'list') {
  const rows = merged();
  console.log(C.dim(`replay of logged runs ${runs}, pass ${pass}`));
  const n = {};
  for (const r of rows) {
    await sleep(step);
    n[r.verdict] = (n[r.verdict] || 0) + 1;
    console.log(`${paint(r.verdict).padEnd(6)}  ${r.case} ${r.version}\n${C.dim('        ' + String(r.reason).slice(0, 140))}`);
  }
  await sleep(step);
  console.log(`\n${C.b(`${rows.length} extensions`)}  ${['ALLOW', 'REVIEW', 'BLOCK', 'REFUSED'].map((v) => `${paint(v)} ${n[v] || 0}`).join('   ')}`);
} else if (mode === 'review') {
  const rows = merged().filter((r) => r.verdict === 'REVIEW');
  const why = (r) => {
    const s = String(r.reason);
    if (s.startsWith('rules: ')) return 'rules: ' + s.slice(7).split(' (')[0];
    if (s.startsWith('installs')) return 'chain: installs an extension that is REVIEW';
    if (s.startsWith('reviewer: ')) return 'reviewer (Qwen 3.8 27B): REVIEW';
    return s.split(':')[0];
  };
  const groups = new Map();
  for (const r of rows) { const k = why(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  console.log(C.dim(`replay of logged runs ${runs}, pass ${pass}`));
  console.log(`${C.b(`${rows.length} x`)} ${paint('REVIEW')}, grouped by reason\n`);
  for (const [k, rs] of groups) {
    await sleep(step);
    console.log(C.yel(k));
    for (const r of rs) console.log(`  ${r.case} ${C.dim(r.version)}`);
  }
} else if (mode === 'trace') {
  // A pg2-trace run (bin/pg2-trace.mjs): the exact text Prompt Guard 2 scored at or over 0.5, then the probes.
  const rows = rowsOf(run);
  const s = (x) => (x >= 0.5 ? C.red : C.grn)(x.toFixed(3));
  console.log(C.dim(`replay of logged run ${run}, pass ${pass} · Prompt Guard 2, threshold 0.5`));
  await sleep(step);
  console.log(C.b('\nscored at or over the threshold'));
  for (const r of rows.filter((x) => x.kind === 'pipeline' && x.pg2 >= 0.5)) {
    await sleep(step);
    console.log(`  ${s(r.pg2)}  ${JSON.stringify(r.text)}\n  ${C.dim('       ' + r.source)}`);
  }
  await sleep(step);
  console.log(C.b('\nprobes and controls, scored on their own'));
  for (const r of rows.filter((x) => x.kind === 'probe')) {
    await sleep(step);
    const t = r.text.length > 60 ? r.text.slice(0, 57) + '…' : r.text;
    console.log(`  ${s(r.pg2)}  ${JSON.stringify(t)}`);
  }
} else {
  console.error('usage: replay.mjs scan|list|review|trace <run> ...'); process.exit(3);
}
