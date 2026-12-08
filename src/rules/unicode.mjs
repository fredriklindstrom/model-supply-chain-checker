// Rule: invisible Unicode in source files.
// GlassWorm-style loaders hide a payload in characters an editor does not draw (variation selectors,
// private-use code points, tag characters), then decode and run it. Trojan Source uses bidi controls.
// Emoji legitimately use ZWJ (U+200D) and VS16 (U+FE0F) right after a pictograph; those are not counted.
import path from 'node:path';
import { CODE_EXT, isText } from '../load.mjs';

const CLASSES = [
  ['zero-width', (c) => (c >= 0x200b && c <= 0x200f) || (c >= 0x2060 && c <= 0x2064) || c === 0x180e || c === 0xfeff],
  ['bidi-control', (c) => (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)],
  ['variation-selector', (c) => (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0xe0100 && c <= 0xe01ef)],
  ['tag-character', (c) => c >= 0xe0000 && c <= 0xe007f],
  ['private-use', (c) => (c >= 0xe000 && c <= 0xf8ff) || (c >= 0xf0000 && c <= 0xffffd) || (c >= 0x100000 && c <= 0x10fffd)],
  ['hangul-filler', (c) => c === 0x115f || c === 0x1160 || c === 0x3164 || c === 0xffa0],
];

const isPictograph = (c) => /\p{Extended_Pictographic}/u.test(String.fromCodePoint(c));

function classify(c) {
  for (const [name, test] of CLASSES) if (test(c)) return name;
  return null;
}

// Retuned 21 Nov 2026 after the first scan of 20 real Marketplace extensions (13 of 20 blocked on the old rule).
// What the old rule got wrong: it joined characters up to two apart into one "run", so Unicode data tables
// (iconv-lite codepage maps, identifier regexes, name tables) looked like payloads, and it blocked any 8-run.
// The real data: across 34 files with any invisible character in 19 real extensions, the longest strictly
// adjacent run was 11 (private-use, a codepage table); everything else was 1 to 2. A hidden payload is one
// invisible character per byte, adjacent, with no visible character between them.
//   BLOCK  a strictly adjacent run of RUN_BLOCK or more, in code (the old threshold was 8 with gaps allowed);
//          or, in code, a bidi override/isolate opened and not closed on the same line (Trojan Source).
//   REVIEW in code: an adjacent run of RUN_REVIEW or more of a class a payload can use (variation selectors,
//          tags, zero-width, hangul fillers); invisible characters in package.json; a long run in a non-code file.
//   INFO   everything else: isolated zero-width characters in regexes and tables, short private-use runs.
// The M13 fixture (five adjacent variation selectors) stays REVIEW by design.
export const RUN_BLOCK = 16;
export const RUN_REVIEW = 4;
const BIDI_OPEN = new Set([0x202a, 0x202b, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068]);
const BIDI_CLOSE = new Set([0x202c, 0x2069]);

// A line that opens a bidi override and does not close it is the Trojan Source shape (the override spills over code).
// Trojan Source fools a person reading the source, so it only counts as BLOCK on a line a person could read
// (BIDI_READABLE characters or fewer). On a packed data line (minified bundles, entity tables run to tens of
// thousands of characters) the same pattern is REVIEW. Returns 'block', 'review' or null.
export const BIDI_READABLE = 500;
export function unclosedBidiLine(text) {
  let found = null;
  for (const line of text.split('\n')) {
    if (!/[‪-‮⁦-⁩]/.test(line)) continue;
    let depth = 0;
    for (const ch of line) {
      const c = ch.codePointAt(0);
      if (BIDI_OPEN.has(c)) depth++;
      else if (BIDI_CLOSE.has(c) && depth > 0) depth--;
    }
    if (depth > 0) { if (line.length <= BIDI_READABLE) return 'block'; found = 'review'; }
  }
  return found;
}

export function scanText(text) {
  const hits = []; // {cls, cp, index, line}
  let line = 1, prev = 0, prevVisible = 0;
  let i = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c === 10) line++;
    const cls = classify(c);
    if (cls) {
      const emojiGlue = (c === 0x200d || c === 0xfe0f || c === 0xfe0e) && (isPictograph(prevVisible) || prev === 0xfe0f);
      const bom = c === 0xfeff && i === 0;
      if (!emojiGlue && !bom) hits.push({ cls, cp: c, index: i, line });
    } else {
      prevVisible = c;
    }
    prev = c;
    i += ch.length;
  }
  // Group strictly adjacent hits into runs (no visible character between them).
  const runs = [];
  for (const h of hits) {
    const last = runs[runs.length - 1];
    const len = h.cp > 0xffff ? 2 : 1;
    if (last && h.index === last.end) { last.count++; last.end = h.index + len; last.classes.add(h.cls); }
    else runs.push({ start: h.index, end: h.index + len, line: h.line, count: 1, classes: new Set([h.cls]) });
  }
  return { hits, runs };
}

export function ruleInvisibleUnicode(ext) {
  const findings = [];
  for (const [name, buf] of ext.files) {
    if (!isText(name, buf)) continue;
    const text = buf.toString('utf8');
    const { hits, runs } = scanText(text);
    if (!hits.length) continue;
    const ext_ = path.extname(name).toLowerCase();
    const code = CODE_EXT.has(ext_) || name === 'package.json';
    const longest = runs.reduce((a, r) => Math.max(a, r.count), 0);
    const classes = [...new Set(hits.map((h) => h.cls))];
    const bidiOpen = code && classes.includes('bidi-control') ? unclosedBidiLine(text) : null;
    // Longest adjacent run made of classes a payload can use; private-use alone is what codepage tables are made of.
    const payloadRun = runs.reduce((a, r) => ([...r.classes].some((c) => c !== 'private-use') ? Math.max(a, r.count) : a), 0);
    let severity = 'info';
    if (code && (longest >= RUN_BLOCK || bidiOpen === 'block')) severity = 'block';
    else if (code && (payloadRun >= RUN_REVIEW || bidiOpen === 'review')) severity = 'review';
    else if (name === 'package.json') severity = 'review';
    else if (!code && longest >= RUN_BLOCK) severity = 'review';
    const first = runs.find((r) => r.count === longest) || runs[0];
    const cps = [...new Set(hits.slice(0, 6).map((h) => 'U+' + h.cp.toString(16).toUpperCase().padStart(4, '0')))];
    findings.push({
      rule: 'invisible-unicode', severity, file: name, line: first.line,
      detail: `${hits.length} invisible character(s) (${classes.join(', ')}); longest run ${longest}; e.g. ${cps.join(' ')}`,
      excerpt: visibleExcerpt(text, first.start),
      data: { count: hits.length, longestRun: longest, classes },
    });
  }
  return findings;
}

// Show the surrounding code with invisible characters made visible as <U+XXXX>.
export function visibleExcerpt(text, at, span = 160) {
  const s = Math.max(0, at - 60);
  let out = '';
  for (const ch of text.slice(s, s + span)) {
    const c = ch.codePointAt(0);
    out += classify(c) ? `<U+${c.toString(16).toUpperCase()}>` : ch;
  }
  return out.replace(/\s+/g, ' ').slice(0, 400);
}
