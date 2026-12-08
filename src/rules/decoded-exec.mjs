// Rule: strings that are decoded and then executed.
// Text heuristics, not a JavaScript parser: it looks for a decoder (base64, hex, char codes, code-point
// arithmetic on invisible characters, inflate) feeding an executor (eval, Function, vm, child_process,
// dynamic require/import), either inside the same call or through one variable.
// It cannot follow data through objects, closures or several files. The model reviewer sees what it can't.
//
// Retuned 21 Nov 2026 after the first scan of 20 real Marketplace extensions (9 of the 13 BLOCKs came from this rule).
// Two causes, both of the matcher and not of the idea:
//   1. "child_process" was matched on the bare method names exec( / spawn( / fork(, so RegExp.exec(), a project's own
//      r.exec(...) wrapper and every minified `x.exec(` counted as starting a process. Now a child_process executor only
//      counts when this file imports child_process, and only through the names it was imported as.
//   2. "through one variable" matched by name across the whole file. Minified bundles reuse one-letter names in
//      every scope, so `e = String.fromCharCode(...)` anywhere made every later `e` a decoded value. Now the assignment
//      must sit within FLOW_WINDOW characters before the executor call.
// Also: parseInt(x, 16) alone is number parsing, so it is a decoder only when it parses hex pairs out of a string
// (the way a hex payload is decoded). A direct decoder inside the executor's own call (the M14 shape) is unchanged.
import path from 'node:path';
import { CODE_EXT, isText } from '../load.mjs';

export const FLOW_WINDOW = 800;

export const DECODERS = [
  ['base64/hex Buffer', /Buffer\.from\s*\([^()]*(?:\([^()]*\)[^()]*)*,\s*['"`](?:base64|base64url|hex)['"`]\s*\)/g],
  ['atob', /\batob\s*\(/g],
  ['String.fromCharCode', /String\.fromCharCode\s*\(/g],
  ['code-point arithmetic', /codePointAt\s*\([^)]*\)\s*-\s*(?:0x[0-9a-f]+|\d{4,})/gi],
  ['parseInt hex pairs', /parseInt\s*\([^()]*(?:substr|substring|slice)\s*\([^()]*,\s*2\s*\)[^()]*,\s*16\s*\)/g],
  ['inflate/gunzip', /\b(?:inflateSync|inflateRawSync|gunzipSync|brotliDecompressSync)\s*\(/g],
  ['decodeURIComponent(escape)', /decodeURIComponent\s*\(\s*escape\s*\(/g],
  ['long \\x escape run', /(?:\\x[0-9a-fA-F]{2}){40,}/g],
];

// Executors that run code. child_process is handled separately (see cpBindings).
export const EXECUTORS = [
  ['eval', /(?<![\w.$])eval\s*\(/g],
  ['new Function', /\bnew\s+Function\s*\(/g],
  ['Function()', /(?<![\w.$])Function\s*\(/g],
  ['vm', /\bvm\s*\.\s*(?:runInThisContext|runInNewContext|runInContext|compileFunction)\s*\(|new\s+vm\.Script\s*\(/g],
  ['Module._compile', /\._compile\s*\(/g],
  ['dynamic require', /\brequire\s*\(\s*(?!['"`][^'"`]*['"`]\s*\))/g],
  ['dynamic import', /\bimport\s*\(\s*(?!['"`][^'"`]*['"`]\s*\))/g],
];

const CP_METHODS = '(?:exec|execSync|spawn|spawnSync|execFile|execFileSync|fork)';
const CP_MOD = `['"\`](?:node:)?child_process['"\`]`;
const ID = '[A-Za-z_$][\\w$]*';
const esc = (s) => s.replace(/\$/g, '\\$');

// How this file refers to child_process: names bound to the module, and method names pulled out of it.
export function cpBindings(text) {
  const mods = new Set(), fns = new Set();
  if (!/child_process/.test(text)) return { mods, fns };
  for (const m of text.matchAll(new RegExp(`(?:const|let|var)\\s+(${ID})\\s*=\\s*(?:[\\w$.]+\\()?\\s*require\\s*\\(\\s*${CP_MOD}\\s*\\)`, 'g'))) mods.add(m[1]);
  for (const m of text.matchAll(new RegExp(`(?:const|let|var)\\s*\\{([^}]*)\\}\\s*=\\s*(?:[\\w$.]+\\()?\\s*require\\s*\\(\\s*${CP_MOD}\\s*\\)`, 'g')))
    for (const part of m[1].split(',')) { const n = part.split(':').pop().trim(); if (new RegExp(`^${ID}$`).test(n)) fns.add(n); }
  for (const m of text.matchAll(new RegExp(`import\\s+\\*\\s+as\\s+(${ID})\\s+from\\s+${CP_MOD}`, 'g'))) mods.add(m[1]);
  for (const m of text.matchAll(new RegExp(`import\\s+(${ID})\\s+from\\s+${CP_MOD}`, 'g'))) mods.add(m[1]);
  for (const m of text.matchAll(new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s+${CP_MOD}`, 'g')))
    for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (new RegExp(`^${ID}$`).test(n || '')) fns.add(n); }
  return { mods, fns };
}

// All executor call sites in a file, as { name, index, open }. index is the start of the match; open is the "(" that
// starts the executor's own argument list (for require("child_process").exec( and (0, cp.exec)( it is not the first "(").
export function* findExecutors(text) {
  for (const [ename, re] of EXECUTORS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) yield { name: ename, index: m.index, open: text.indexOf('(', m.index) };
  }
  const { mods, fns } = cpBindings(text);
  const inline = new RegExp(`require\\s*\\(\\s*${CP_MOD}\\s*\\)\\s*\\.\\s*${CP_METHODS}\\s*\\(`, 'g');
  for (const m of text.matchAll(inline)) yield { name: 'child_process', index: m.index, open: m.index + m[0].length - 1 };
  if (mods.size) {
    const alt = [...mods].map(esc).join('|');
    // alias.exec(...) and the bundler form (0, alias.exec)(...)
    const re = new RegExp(`(?<![\\w$.])(?:${alt})\\s*\\.\\s*${CP_METHODS}\\s*\\(|\\(\\s*0\\s*,\\s*(?:${alt})\\s*\\.\\s*${CP_METHODS}\\s*\\)\\s*\\(`, 'g');
    for (const m of text.matchAll(re)) yield { name: 'child_process', index: m.index, open: m.index + m[0].length - 1 };
  }
  if (fns.size) {
    const alt = [...fns].map(esc).join('|');
    for (const m of text.matchAll(new RegExp(`(?<![\\w$.])(?:${alt})\\s*\\(`, 'g'))) yield { name: 'child_process', index: m.index, open: m.index + m[0].length - 1 };
  }
}

// A global looked up by a computed name, e.g. globalThis['ev' + 'al'].
const DYNAMIC_GLOBAL = /\b(?:globalThis|global|window|self)\s*\[\s*['"`][^'"`]*['"`]\s*\+/g;

// Line numbers by binary search over newline offsets (bundles can be megabytes on one or many lines).
function lineOf(text, idx) {
  let offs = lineCache.get(text);
  if (!offs) {
    offs = [];
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) offs.push(i);
    lineCache.set(text, offs);
    if (lineCache.size > 4) lineCache.delete(lineCache.keys().next().value);
  }
  let lo = 0, hi = offs.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (offs[mid] < idx) lo = mid + 1; else hi = mid; }
  return lo + 1;
}
const lineCache = new Map();

// Text of the balanced (...) argument list starting at the "(" at or after idx.
function callArgs(text, open, max = 4000) {
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < Math.min(text.length, open + max); i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) return text.slice(open + 1, i); }
  }
  return text.slice(open + 1, open + max);
}

function hasDecoder(s) {
  for (const [name, re] of DECODERS) { re.lastIndex = 0; if (re.test(s)) return name; }
  return null;
}

function excerpt(text, idx) {
  return text.slice(Math.max(0, idx - 80), idx + 200).replace(/\s+/g, ' ').slice(0, 300);
}

// Assignments whose right-hand side contains a decoder: [{ v, dec, idx }] sorted by idx.
function decodedAssignments(text) {
  const out = [];
  for (const m of text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([^;\n]{0,2000})/g)) {
    const dec = hasDecoder(m[2]);
    if (dec) out.push({ v: m[1], dec, idx: m.index });
  }
  // Also simple re-assignments, e.g. x = Buffer.from(...).toString()
  for (const m of text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*=\s*(?!=)([^;\n]{0,2000})/g)) {
    const dec = hasDecoder(m[2]);
    if (dec) out.push({ v: m[1], dec, idx: m.index });
  }
  return out.sort((a, b) => a.idx - b.idx);
}

export function ruleDecodedExec(ext) {
  const findings = [];
  for (const [name, buf] of ext.files) {
    if (!CODE_EXT.has(path.extname(name).toLowerCase()) || !isText(name, buf)) continue;
    const text = buf.toString('utf8');
    const assigns = decodedAssignments(text);
    const seen = new Set();
    for (const ex of findExecutors(text)) {
      const args = callArgs(text, ex.open);
      let how = null;
      const direct = hasDecoder(args);
      if (direct) how = `${direct} inside the ${ex.name} call`;
      else if (assigns.length) {
        // Only assignments in the FLOW_WINDOW characters before the call can feed it.
        for (const a of assigns) {
          if (a.idx > ex.index) break;
          if (ex.index - a.idx > FLOW_WINDOW) continue;
          if (new RegExp(`(?<![\\w$.])${esc(a.v)}(?![\\w$])`).test(args)) { how = `${a.dec} → variable ${a.v} → ${ex.name}`; break; }
        }
      }
      if (!how) continue;
      const line = lineOf(text, ex.index);
      const key = `${name}:${line}:${ex.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({ rule: 'decoded-exec', severity: 'block', file: name, line, detail: how, excerpt: excerpt(text, ex.index) });
    }
    DYNAMIC_GLOBAL.lastIndex = 0;
    for (const m of text.matchAll(DYNAMIC_GLOBAL)) {
      findings.push({ rule: 'decoded-exec', severity: 'review', file: name, line: lineOf(text, m.index),
        detail: 'global looked up by a computed name (hides eval/Function from simple searches)', excerpt: excerpt(text, m.index) });
    }
  }
  return findings;
}

// Context for the reviewer: where the extension starts processes or evaluates code at all (not findings).
export function execSites(ext, limit = 12) {
  const sites = [];
  for (const [name, buf] of ext.files) {
    if (!CODE_EXT.has(path.extname(name).toLowerCase()) || !isText(name, buf)) continue;
    const text = buf.toString('utf8');
    for (const ex of findExecutors(text)) {
      sites.push({ file: name, line: lineOf(text, ex.index), kind: ex.name, excerpt: excerpt(text, ex.index).slice(0, 200) });
      if (sites.length >= limit) return sites;
    }
  }
  return sites;
}
