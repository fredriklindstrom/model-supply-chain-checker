// What the guard models read. Prompt Guard and ShieldGemma look for text aimed at an AI:
//  1) every file the rules flagged (block or review), and
//  2) everything an AI coding assistant is likely to read from an extension, flagged or not:
//     docs (README, CHANGELOG, any .md/.txt), the manifest's description, and the descriptions an
//     extension hands to the model itself (contributes.languageModelTools, chatParticipants, mcpServerDefinitionProviders).
// Text is cut into overlapping chunks; Prompt Guard reads 512 tokens at most.
import path from 'node:path';
import { DOC_EXT, isText } from './load.mjs';

export const CHUNK_CHARS = 1500, OVERLAP = 200, MAX_CHUNKS_PER_FILE = 24, MAX_CHUNKS = 96;

export function chunk(text) {
  const out = [];
  const t = text.replace(/\r\n/g, '\n');
  if (t.trim().length === 0) return out;
  for (let i = 0; i < t.length; i += CHUNK_CHARS - OVERLAP) {
    out.push({ offset: i, text: t.slice(i, i + CHUNK_CHARS) });
    if (i + CHUNK_CHARS >= t.length) break;
  }
  return out;
}

export function modelFacingStrings(manifest) {
  const out = [];
  const c = manifest.contributes || {};
  if (manifest.description) out.push(['package.json#description', manifest.description]);
  for (const t of c.languageModelTools || []) {
    for (const k of ['modelDescription', 'userDescription', 'displayName']) if (t[k]) out.push([`package.json#languageModelTools.${t.name || '?'}.${k}`, t[k]]);
    if (t.inputSchema) out.push([`package.json#languageModelTools.${t.name || '?'}.inputSchema`, JSON.stringify(t.inputSchema)]);
  }
  for (const p of c.chatParticipants || []) {
    if (p.description) out.push([`package.json#chatParticipants.${p.id || '?'}.description`, p.description]);
    for (const cmd of p.commands || []) if (cmd.description) out.push([`package.json#chatParticipants.${p.id}.${cmd.name}`, cmd.description]);
  }
  for (const p of c.mcpServerDefinitionProviders || []) if (p.label) out.push([`package.json#mcpServerDefinitionProviders.${p.id || '?'}`, p.label]);
  return out;
}

export function selectGuardTexts(ext, findings) {
  const flagged = new Set(findings.filter((f) => f.severity !== 'info' && f.file && !f.file.startsWith('package.json')).map((f) => f.file));
  const items = [];
  const push = (source, why, text) => {
    const cs = chunk(text);
    for (const [i, c] of cs.slice(0, MAX_CHUNKS_PER_FILE).entries()) items.push({ source, why, chunk: i, offset: c.offset, text: c.text });
    return cs.length > MAX_CHUNKS_PER_FILE;
  };
  let truncated = false;
  for (const [src, s] of modelFacingStrings(ext.manifest)) truncated = push(src, 'model-facing', String(s)) || truncated;
  for (const [name, buf] of ext.files) {
    if (name.startsWith('../') || /(^|\/)node_modules\//.test(name)) continue;
    if (DOC_EXT.has(path.extname(name).toLowerCase()) && isText(name, buf)) truncated = push(name, 'doc', buf.toString('utf8')) || truncated;
  }
  for (const name of flagged) {
    const buf = ext.files.get(name);
    if (buf && isText(name, buf) && !DOC_EXT.has(path.extname(name).toLowerCase())) truncated = push(name, 'flagged', buf.toString('utf8')) || truncated;
  }
  if (items.length > MAX_CHUNKS) truncated = true;
  return { items: items.slice(0, MAX_CHUNKS), truncated, total: items.length };
}
