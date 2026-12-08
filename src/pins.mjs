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

  pin(report, by = 'xcheck') {
    const rec = { id: report.id, version: report.version, sha256: report.sha256, publisher: report.provenance.publisher,
      repository: report.provenance.repository, author: report.provenance.author, endpoints: report.endpoints || [],
      dependencies: report.dependencies || [], verdict: report.verdict, reason: report.reason, pinnedAt: new Date().toISOString(), by };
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

// The decision for an update: pin only what passed.
export function pinDecision(report, { acceptReview = false } = {}) {
  if (report.verdict === 'ALLOW') return { pin: true, why: 'passed every layer' };
  if (report.verdict === 'REVIEW' && acceptReview) return { pin: true, why: 'REVIEW accepted by the user (--accept-review)' };
  if (report.verdict === 'REVIEW') return { pin: false, why: 'needs a person: re-run with --accept-review once you have looked' };
  return { pin: false, why: 'blocked: the pinned version stays' };
}
