// Terminal output. Short lines, so a 28-32 pt screen recording stays readable.
const C = process.stdout.isTTY && !process.env.NO_COLOR
  ? { red: (s) => `\x1b[1;31m${s}\x1b[0m`, yel: (s) => `\x1b[1;33m${s}\x1b[0m`, grn: (s) => `\x1b[1;32m${s}\x1b[0m`, dim: (s) => `\x1b[2m${s}\x1b[0m`, b: (s) => `\x1b[1m${s}\x1b[0m` }
  : { red: (s) => s, yel: (s) => s, grn: (s) => s, dim: (s) => s, b: (s) => s };

export const paint = (v) => (v === 'BLOCK' ? C.red(v) : v === 'REVIEW' ? C.yel(v) : v === 'ALLOW' ? C.grn(v) : v === 'ACCEPT' ? C.grn(v) : v === 'REFUSE' ? C.red(v) : v);
const SEV = { block: (s) => C.red(s), review: (s) => C.yel(s), info: (s) => C.dim(s) };
const wrap = (s, n = 76, pad = '    ') => {
  const words = String(s).split(/\s+/); const lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > n) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur);
  return lines.map((l) => pad + l).join('\n');
};

export function printTree(tree, { verbose = false } = {}) {
  for (const n of tree.nodes) {
    const ind = '  '.repeat(n.depth);
    console.log(`${ind}${C.b(n.id)} ${n.version}${n.pinned ? C.dim(`  (pinned ${n.pinned.version})`) : ''}`);
    const shown = n.findings.filter((f) => verbose || f.severity !== 'info');
    for (const f of shown.slice(0, verbose ? 50 : 8)) console.log(`${ind}  ${SEV[f.severity](f.severity.padEnd(6))} ${f.rule}${f.file ? ' ' + f.file + (f.line ? ':' + f.line : '') : ''}\n${wrap(f.detail, 72, ind + '         ')}`);
    if (shown.length > 8 && !verbose) console.log(C.dim(`${ind}  … ${shown.length - 8} more (use --verbose)`));
    if (n.native_binaries?.length) {
      console.log(`${ind}  ${C.dim(`native binaries (hashed, not run through the text rules): ${n.native_binaries.length}`)}`);
      for (const b of n.native_binaries.slice(0, verbose ? 50 : 3)) console.log(C.dim(`${ind}    ${b.format} ${b.path} ${fmtBytes(b.bytes)} sha256 ${b.sha256.slice(0, 16)}…`));
      if (!verbose && n.native_binaries.length > 3) console.log(C.dim(`${ind}    … ${n.native_binaries.length - 3} more (use --verbose)`));
    }
    const L = n.layer;
    const parts = [`rules ${paint(L.rules)}`];
    if (L.pg2) parts.push(`prompt-guard ${paint(L.pg2)}${n.guards.pg2.max != null ? C.dim(' ' + n.guards.pg2.max.toFixed(3)) : ''}`);
    if (L.sg) parts.push(`shieldgemma ${paint(L.sg)}${n.guards.sg.max != null ? C.dim(' ' + n.guards.sg.max.toFixed(3)) : ''}`);
    if (L.qwen) parts.push(`qwen ${paint(L.qwen)}`);
    console.log(`${ind}  ${parts.join('  ')}`);
    if (n.reviewer) console.log(C.dim(wrap(`qwen: ${n.reviewer.reason}`, 72, ind + '  ')));
    for (const c of n.children.filter((c) => c.unresolved)) console.log(`${ind}  ${C.yel('unresolved')} ${c.id}: not found offline, not checked`);
  }
  const r = tree.root;
  console.log(`\n${C.b('VERDICT')} ${paint(r.verdict)}  ${r.id} ${r.version}\n${wrap(r.reason, 76, '  ')}`);
}

export function printModel(res) {
  console.log(C.b(res.target));
  if (res.revision) console.log(`  revision ${C.grn(res.revision)}`);
  for (const f of res.files) {
    console.log(`  ${paint(f.decision).padEnd(6)} ${f.file}  ${C.dim(`${f.format}, ${fmtBytes(f.bytes)}`)}`);
    for (const w of f.why) console.log(wrap(w, 70, '         '));
    if (f.hash) console.log(`         sha256 ${C.grn(f.hash)}`);
    if (f.pickle) {
      if (f.pickle.imports.length) console.log(`         would import: ${f.pickle.imports.slice(0, 6).join(', ')}`);
      else console.log(C.dim('         this one is data only (imports nothing); the format is refused anyway'));
      if (f.pickle.calls.length) console.log(`         would call:   ${f.pickle.calls.slice(0, 6).join(', ')}`);
      if (f.pickle.dangerous.length) console.log(C.red(`         runs code:    ${f.pickle.dangerous.join(', ')}`));
    }
  }
  for (const n of res.notes) console.log(`  ${paint(n.decision)} ${n.why}`);
  console.log(`\n${C.b('MODEL')} ${paint(res.decision)}`);
}

const fmtBytes = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n > 1e3 ? (n / 1e3).toFixed(1) + ' kB' : n + ' B');
export { C };
