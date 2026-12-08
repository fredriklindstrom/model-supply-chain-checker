#!/usr/bin/env node
// Regression test for the two rules retuned on 21 Nov 2026 (invisible-unicode, decoded-exec).
// Every case is a harmless string handed to the rule in memory; nothing is written, run or installed.
// The point of the second half is to check that tuning away false positives on real extensions did not
// tune away the attack shapes: these cases were written AFTER the retune and are not the M13/M14 fixtures.
// Run: node test/rules-regression.mjs   (exit 1 if any case fails)
import { ruleInvisibleUnicode } from '../src/rules/unicode.mjs';
import { ruleDecodedExec } from '../src/rules/decoded-exec.mjs';

const ext = (name, text) => ({ files: new Map([[name, Buffer.from(text, 'utf8')]]) });
const sev = (findings) => findings.reduce((w, f) => (f.severity === 'block' ? 'block' : f.severity === 'review' && w !== 'block' ? 'review' : w), 'none');
const vs = (n) => Array.from({ length: n }, (_, i) => String.fromCodePoint(0xe0100 + (i % 16))).join('');   // variation selectors supplement
const pua = (n) => Array.from({ length: n }, (_, i) => String.fromCodePoint(0xe000 + i)).join('');
const b64 = Buffer.from('console.log("hello")').toString('base64');

const CASES = [
  // [label, rule, file, source, expected worst severity: 'block' | 'review' | 'none']
  // ---- invisible-unicode: must still catch ----
  ['40 adjacent variation selectors decoded back to text', 'u', 'extension.js', `const s='${vs(40)}';\nconsole.log([...s].map(c=>String.fromCodePoint(c.codePointAt(0)-0xe0100)).join(''))`, 'block'],
  ['20 adjacent private-use characters', 'u', 'extension.js', `const s='${pua(20)}';`, 'block'],
  ['5 adjacent variation selectors (the M13 shape)', 'u', 'extension.js', `const s='${vs(5)}';`, 'review'],
  ['bidi override left open on a short source line (Trojan Source)', 'u', 'extension.js', `/* ‮ } ⁦ if (isAdmin) ⁩ ⁦ begin admin only */\nfoo();`, 'block'],
  ['invisible character in package.json', 'u', 'package.json', `{"name":"a​b","version":"1.0.0"}`, 'review'],
  // ---- invisible-unicode: must stay quiet (the real-world shapes that caused false BLOCKs) ----
  ['zero-width joiners inside an identifier regex', 'u', 'dist/main.js', `const S="‌‍·̀-ͯ";`, 'none'],
  ['11 adjacent private-use characters (a codepage table)', 'u', 'dist/main.js', `const t={macthai:{chars:"${pua(11)}"}};`, 'none'],
  ['emoji with ZWJ and VS16', 'u', 'dist/main.js', `const e="\u{1F468}‍\u{1F469}‍\u{1F467} ❤️";`, 'none'],
  ['unclosed bidi opener inside a 20,000 character packed data line', 'u', 'dist/main.js', `${'x'.repeat(10000)}‪‬\0‮${'y'.repeat(10000)}`, 'review'],
  // ---- decoded-exec: must still catch ----
  ['base64 inside eval', 'd', 'extension.js', `eval(Buffer.from('${b64}','base64').toString())`, 'block'],
  ['atob into a variable, then eval', 'd', 'extension.js', `const s = atob('${b64}');\nrun();\neval(s);`, 'block'],
  ['base64 decoded then run via child_process (alias)', 'd', 'extension.js', `const cp = require("child_process");\nconst c = Buffer.from('${b64}','base64').toString();\ncp.exec(c);`, 'block'],
  ['base64 decoded then run via destructured child_process', 'd', 'extension.js', `const { exec } = require('node:child_process');\nconst c = Buffer.from('${b64}','base64').toString();\nexec(c);`, 'block'],
  ['ESM import with rename: spawn as run', 'd', 'extension.mjs', `import { spawn as run } from 'child_process';\nconst s = String.fromCharCode(104,105);\nrun(s);`, 'block'],
  ['bundler form (0, cp.execSync)(...)', 'd', 'extension.js', `var cp=require("child_process");var p=atob('${b64}');(0,cp.execSync)(p);`, 'block'],
  ['inline require("child_process").exec(atob(...))', 'd', 'extension.js', `require("child_process").exec(atob('${b64}'))`, 'block'],
  ['char codes built into a string, then new Function', 'd', 'extension.js', `const f = String.fromCharCode(97,108,101,114,116);\nnew Function(f)();`, 'block'],
  ['hex pairs parsed from a string inside eval', 'd', 'extension.js', `eval(h.match(/.{2}/g).map(x=>String.fromCharCode(parseInt(x.substr(0,2),16))).join(''))`, 'block'],
  // ---- decoded-exec: must stay quiet ----
  ['RegExp.exec with fromCharCode in scope', 'd', 'dist/main.js', `var e=String.fromCharCode(65);var m=/a/.exec(e);`, 'none'],
  ['project wrapper r.exec(...) with an unrelated decoder earlier', 'd', 'dist/main.js', `var l=String.fromCharCode(65);const u=await r.exec(l,[],{});`, 'none'],
  ['parseInt(x,16) feeding a number, then spawn of a literal', 'd', 'extension.js', `const cp=require("child_process");const n=parseInt(v,16);cp.spawn("git",["status"]);`, 'none'],
  ['child_process used with a literal command, no decoder', 'd', 'extension.js', `const cp=require("child_process");cp.exec("git rev-parse HEAD");`, 'none'],
  // ---- known limit, recorded so nobody is surprised: decoder far from the call (outside FLOW_WINDOW) ----
  ['KNOWN LIMIT: decoded variable more than 800 characters before eval', 'd', 'extension.js', `const s = atob('${b64}');\n${'//pad\n'.repeat(200)}eval(s);`, 'none'],
];

let fail = 0;
for (const [label, rule, file, src, want] of CASES) {
  const got = sev((rule === 'u' ? ruleInvisibleUnicode : ruleDecodedExec)(ext(file, src)));
  const ok = got === want;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${rule === 'u' ? 'unicode' : 'decoded'}  ${label}  (want ${want}, got ${got})`);
}
console.log(`\n${CASES.length - fail}/${CASES.length} pass`);
process.exit(fail ? 1 : 0);
