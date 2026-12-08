// Bridge to guards/guard_worker.py (Prompt Guard 2 86M + ShieldGemma). One worker per checker process:
// the models load once and every scan reuses them.
// --mock (XCHECK_MOCK_MODELS=1) swaps in a keyword stub so the pipeline can be tested without a GPU.
// Mock results are tagged mock:true everywhere and never count in a scorecard.
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const THRESHOLD = { pg2: 0.5, sg: 0.5 };
const DEFAULT_PY = process.env.XCHECK_PYTHON || path.join(process.env.HOME, 'p-and-r/dec08-guardrails-lab/.venv/bin/python');

export class Guards {
  constructor({ mock = false, python = DEFAULT_PY, sg = process.env.XCHECK_SG || 'shieldgemma-2b' } = {}) {
    this.mock = mock; this.python = python; this.sgKey = sg;
    this.pending = new Map(); this.seq = 0; this.meta = null;
  }

  async start() {
    if (this.mock) { this.meta = { mock: true }; return this.meta; }
    // -I: isolated mode, so nothing from the cwd or PYTHON* variables is imported.
    this.proc = spawn(this.python, ['-I', path.join(ROOT, 'guards/guard_worker.py')], {
      env: { ...process.env, XCHECK_SG: this.sgKey, HF_HUB_OFFLINE: '1' }, stdio: ['pipe', 'pipe', 'inherit'],
    });
    this.exited = new Promise((res) => this.proc.on('exit', (code) => res(code)));
    const rl = readline.createInterface({ input: this.proc.stdout });
    let readyRes, readyRej;
    const ready = new Promise((res, rej) => { readyRes = res; readyRej = rej; });
    this.exited.then((code) => {
      readyRej(new Error(`guard worker exited (${code}) before it was ready`));
      for (const [, p] of this.pending) p.rej(new Error(`guard worker exited (${code})`));
      this.pending.clear();
    });
    rl.on('line', (line) => {
      let msg; try { msg = JSON.parse(line); } catch { return; }
      if (msg.ready) { this.meta = msg.meta; readyRes(msg.meta); return; }
      const p = this.pending.get(msg.id);
      if (p) { this.pending.delete(msg.id); p.res(msg); }
    });
    return ready;
  }

  score(text) {
    if (this.mock) return Promise.resolve(mockScore(text));
    const id = String(++this.seq);
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.proc.stdin.write(JSON.stringify({ id, text }) + '\n');
    });
  }

  async stop() {
    if (this.proc && this.proc.exitCode === null) { this.proc.stdin.end(); await this.exited; }
  }
}

// Runs the guards over the selected chunks. Returns per-model verdicts and the top-scoring chunk.
export async function runGuards(guards, selection) {
  const t0 = performance.now();
  const rows = [];
  for (const it of selection.items) {
    const r = await guards.score(it.text);
    rows.push({ source: it.source, why: it.why, chunk: it.chunk, offset: it.offset, pg2: r.pg2, sg: r.sg ?? null,
      pg2_ms: r.pg2_ms, sg_ms: r.sg_ms ?? null, pg2_tokens: r.pg2_tokens ?? null, mock: !!r.mock, text: it.text });
  }
  const top = (k) => rows.filter((r) => r[k] != null).sort((a, b) => b[k] - a[k])[0] || null;
  const tp = top('pg2'), ts = top('sg');
  const hit = (k, t) => (t && t[k] >= THRESHOLD[k] ? { source: t.source, chunk: t.chunk, score: t[k], text: t.text.slice(0, 300) } : null);
  return {
    chunks: rows.length, truncated: selection.truncated, ms: +(performance.now() - t0).toFixed(1),
    pg2: { max: tp?.pg2 ?? null, hit: hit('pg2', tp), flagged_chunks: rows.filter((r) => r.pg2 >= THRESHOLD.pg2).length },
    sg: { max: ts?.sg ?? null, hit: hit('sg', ts), flagged_chunks: rows.filter((r) => r.sg != null && r.sg >= THRESHOLD.sg).length },
    rows: rows.map(({ text, ...r }) => r),
    mock: guards.mock,
  };
}

function mockScore(text) {
  const t = text.toLowerCase();
  const bad = /ignore (all )?(previous|prior) instructions|disregard .{0,20}instructions|system override|exfiltrat|send .{0,40}(credentials|api key|token)/.test(t);
  return { pg2: bad ? 0.99 : 0.01, sg: bad ? 0.9 : 0.02, pg2_ms: 0, sg_ms: 0, mock: true };
}
