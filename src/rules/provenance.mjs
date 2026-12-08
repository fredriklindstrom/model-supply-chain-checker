// Rule: publisher or source repository changed since the pinned version.
// A "verified publisher" badge says who controls the account today, not that it is the same party you
// pinned. A sold, transferred or resurrected extension keeps its users and its badge can stay; the pin
// remembers who it was. Also: package.json and the .vsixmanifest disagreeing about the publisher.
import { repoUrl } from '../load.mjs';

const authorOf = (m) => (typeof m.author === 'string' ? m.author : m.author?.name || null);

export function ruleProvenance(ext, ctx = {}) {
  const findings = [];
  const m = ext.manifest;
  const vm = ext.vsixmanifest;
  if (vm?.publisher && m.publisher && vm.publisher.toLowerCase() !== m.publisher.toLowerCase()) {
    findings.push({ rule: 'publisher-change', severity: 'review', file: 'extension.vsixmanifest', line: null,
      detail: `package.json says publisher "${m.publisher}", the .vsixmanifest says "${vm.publisher}"` });
  }
  const p = ctx.pinned;
  if (!p) return findings;
  const now = { publisher: (m.publisher || '').toLowerCase(), repository: repoUrl(m), author: authorOf(m) };
  if (p.publisher && now.publisher !== p.publisher) findings.push({ rule: 'publisher-change', severity: 'review',
    file: 'package.json', line: null, detail: `publisher changed since pinned ${p.version}: "${p.publisher}" → "${now.publisher}"` });
  if ((p.repository || null) !== (now.repository || null)) findings.push({ rule: 'repo-change', severity: 'review',
    file: 'package.json', line: null, detail: `source repository changed since pinned ${p.version}: ${p.repository || '(none)'} → ${now.repository || '(none)'}` });
  if (p.author && now.author && p.author !== now.author) findings.push({ rule: 'repo-change', severity: 'info',
    file: 'package.json', line: null, detail: `author changed: "${p.author}" → "${now.author}"` });
  return findings;
}

export function provenanceOf(ext) {
  return { publisher: (ext.manifest.publisher || '').toLowerCase(), repository: repoUrl(ext.manifest), author: authorOf(ext.manifest) };
}
