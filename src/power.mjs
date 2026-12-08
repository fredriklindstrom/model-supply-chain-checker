// Power, memory watchdog and the open-app list for every run. No root needed.
// Power comes from the Nov 17 bench's `bench-power --ioreport` (IOReport energy counters, the same
// sampler Bench Monitor uses). Each sample covers (arrival - interval_s, arrival]; energy over a scan is the
// sum of watts x seconds over the samples that overlap it, pro rata at the edges.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BENCH_POWER = process.env.XCHECK_BENCH_POWER || path.join(process.env.HOME, 'p-and-r/nov17-bench/sampler/.build/release/bench-power');

export class PowerSampler {
  constructor({ intervalMs = 250 } = {}) { this.intervalMs = intervalMs; this.samples = []; this.available = false; this.note = null; }

  start() {
    if (!fs.existsSync(BENCH_POWER)) { this.note = `bench-power not found at ${BENCH_POWER}; no power figures`; return this; }
    fs.mkdirSync(path.join(ROOT, 'power/runs'), { recursive: true });
    this.proc = spawn(BENCH_POWER, ['--ioreport', '--interval-ms', String(this.intervalMs), '--watch-pid', String(process.pid),
      '--project', path.join(ROOT, 'power'), '--stdout'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    this.proc.stderr.on('data', (d) => { err += d; });
    this.proc.on('exit', (c) => { if (c) this.note = `bench-power exited ${c}: ${err.trim().slice(0, 200)}`; });
    readline.createInterface({ input: this.proc.stdout }).on('line', (line) => {
      try {
        const r = JSON.parse(line);
        if (r.type !== 'power') return;
        this.available = true;
        const end = Date.now();
        this.samples.push({ start: end - (r.interval_s || this.intervalMs / 1000) * 1000, end, pkg: r.pkg_power_w, gpu: r.gpu_power_w, cpu: r.cpu_power_w, dram: r.dram_power_w, src: r.energy_source });
        if (this.samples.length > 200000) this.samples.splice(0, 100000);
      } catch {}
    });
    return this;
  }

  // Energy in Wh between two Date.now() stamps. null when no sample overlaps (scan shorter than one sample).
  window(t0, t1) {
    let pkg = 0, gpu = 0, covered = 0, n = 0, peakGpu = null;
    for (const s of this.samples) {
      const a = Math.max(t0, s.start), b = Math.min(t1, s.end);
      if (b <= a) continue;
      const sec = (b - a) / 1000;
      if (s.pkg != null) pkg += s.pkg * sec;
      if (s.gpu != null) { gpu += s.gpu * sec; peakGpu = Math.max(peakGpu ?? 0, s.gpu); }
      covered += sec; n++;
    }
    const dur = (t1 - t0) / 1000;
    if (!n) return { wh_pkg: null, wh_gpu: null, avg_pkg_w: null, avg_gpu_w: null, samples: 0, seconds: +dur.toFixed(3) };
    return { wh_pkg: +(pkg / 3600).toFixed(6), wh_gpu: +(gpu / 3600).toFixed(6), avg_pkg_w: +(pkg / covered).toFixed(2),
      avg_gpu_w: +(gpu / covered).toFixed(2), peak_gpu_w: peakGpu, samples: n, seconds: +dur.toFixed(3), coverage: +(covered / dur).toFixed(2) };
  }

  stop() { try { this.proc?.kill('SIGTERM'); } catch {} }
}

// Memory watchdog: free-memory level from the kernel (percent). Below the floor the run stops itself and the
// row says "did not fit", which is a result, not a bug.
export class Watchdog {
  constructor({ floorPct = 8, everyMs = 2000, onTrip } = {}) { this.floorPct = floorPct; this.everyMs = everyMs; this.onTrip = onTrip; this.min = null; }
  level() { try { return parseInt(execFileSync('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_level'], { encoding: 'utf8' }), 10); } catch { return null; } }
  start() {
    this.timer = setInterval(() => {
      const l = this.level();
      if (l == null) return;
      this.min = this.min == null ? l : Math.min(this.min, l);
      if (l < this.floorPct && !this.tripped) { this.tripped = true; this.onTrip?.(l); }
    }, this.everyMs);
    this.timer.unref();
    return this;
  }
  stop() { clearInterval(this.timer); }
}

export function foregroundApps() {
  try {
    const out = execFileSync('/usr/bin/osascript', ['-e', 'tell application "System Events" to get name of (processes where background only is false)'],
      { encoding: 'utf8', timeout: 15000 });
    return out.split(',').map((s) => s.trim()).filter(Boolean);
  } catch (e) { return [`(not recorded: ${String(e.message).split('\n')[0].slice(0, 120)})`]; }
}

export function machine() {
  const q = (k) => { try { return execFileSync('/usr/sbin/sysctl', ['-n', k], { encoding: 'utf8' }).trim(); } catch { return null; } };
  let os = null; try { os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim(); } catch {}
  return { chip: q('machdep.cpu.brand_string'), mem_gb: Math.round(Number(q('hw.memsize')) / 2 ** 30), macos: os, node: process.version,
    wired_limit_mb: q('iogpu.wired_limit_mb') };
}
