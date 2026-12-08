// F7: the checker decides, VS Code enforces. The pin file becomes VS Code's `extensions.allowed` setting.
// VS Code docs (code.visualstudio.com/docs/enterprise/extensions, "Configure allowed extensions", read 26 Nov 2026):
//   - supported from VS Code 1.96; the key is an extension id, a publisher id or "*"; the value is true/false, "stable", or
//     an array of exact versions ("3.0.0" or "5.0.0@darwin-x64"); version ranges are not supported;
//   - "*": false blocks everything not matched by a more specific rule; "extensions that do not match an allow rule are blocked";
//   - an installed extension or version that is blocked is disabled;
//   - for locally supplied VSIX packages the rules use the identifiers DECLARED IN THE PACKAGE: they do not verify its origin,
//     prevent changes to local extension files, or limit runtime permissions.
// Not stated in the docs: how packs and extensionDependencies are treated, and what happens on an update to an unlisted version
// (by the rule above it should be blocked). Those are tested on camera (F9), not assumed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const DEFAULT_SETTINGS = path.join(os.homedir(), 'Library/Application Support/Code/User/settings.json');

// Each ALLOW pin at its exact version (and each REVIEW or guard-only BLOCK a person accepted); everything else off. Ids are written as pinned (lower case).
export function buildAllowed(pins) {
  const out = { '*': false };
  for (const id of Object.keys(pins.data.pins).sort()) {
    const p = pins.data.pins[id];
    if (p.verdict !== 'ALLOW' && !p.acceptedReview && !p.acceptedBlock) continue; // only what passed, or what a person accepted
    out[id] = [p.version];
  }
  return out;
}

export function allowedBlock(allowed) {
  return JSON.stringify({ 'extensions.allowed': allowed }, null, 2);
}

// Merge into settings.json. The file is JSONC in practice; if it does not parse as plain JSON we refuse rather than rewrite
// a file with comments in it. Backs up first. Changes only the `extensions.allowed` key.
export function writeAllowed(allowed, file = DEFAULT_SETTINGS) {
  let cur = {};
  let existed = false;
  if (fs.existsSync(file)) {
    existed = true;
    const txt = fs.readFileSync(file, 'utf8');
    if (txt.trim()) {
      try { cur = JSON.parse(txt); }
      catch (e) { throw new Error(`${file} is not plain JSON (comments or trailing commas?): ${e.message}. Not written. Paste the block in by hand.`); }
    }
  }
  let backup = null;
  if (existed) { backup = `${file}.bak-xcheck-${new Date().toISOString().replace(/[:.]/g, '-')}`; fs.copyFileSync(file, backup); }
  else fs.mkdirSync(path.dirname(file), { recursive: true });
  const before = cur['extensions.allowed'] ?? null;
  cur['extensions.allowed'] = allowed;
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cur, null, 4) + '\n');
  fs.renameSync(tmp, file);
  return { file, backup, replaced: before };
}
