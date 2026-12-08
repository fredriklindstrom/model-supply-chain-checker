// The rules layer: no model, milliseconds, explainable. Each rule returns findings:
// { rule, severity: 'block' | 'review' | 'info', file, line, detail, excerpt?, data? }
import { ruleInvisibleUnicode } from './unicode.mjs';
import { ruleHooks } from './hooks.mjs';
import { ruleDecodedExec } from './decoded-exec.mjs';
import { ruleEndpoints } from './endpoints.mjs';
import { ruleProvenance } from './provenance.mjs';
import { ruleChain } from './chain.mjs';

export const RULES = [
  ['invisible-unicode', ruleInvisibleUnicode],
  ['install-hooks', ruleHooks],
  ['decoded-exec', ruleDecodedExec],
  ['endpoints', ruleEndpoints],
  ['provenance', ruleProvenance],
  ['chain', ruleChain],
];

export function runRules(ext, ctx = {}) {
  const out = [];
  const timing = {};
  for (const [name, fn] of RULES) {
    const t0 = performance.now();
    try { out.push(...fn(ext, ctx)); }
    catch (e) { out.push({ rule: name, severity: 'review', file: null, line: null, detail: `rule crashed: ${e.message}` }); }
    timing[name] = +(performance.now() - t0).toFixed(2);
  }
  return { findings: out, timing };
}

export const SEVERITY_RANK = { info: 0, review: 1, block: 2 };
export function worst(findings) {
  let w = 'info';
  for (const f of findings) if (SEVERITY_RANK[f.severity] > SEVERITY_RANK[w]) w = f.severity;
  return w;
}
