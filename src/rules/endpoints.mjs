// Rule: network endpoints in code, and which are new since the pinned version.
// Hosts come from URLs and quoted IP literals in code files. URLs in comments and docs are included
// (a regex can't tell), so first sight is informational; a NEW host against the pin is a review item.
// A short list of hosts that malware uses for drop sites or command channels is flagged on first sight.
import path from 'node:path';
import { CODE_EXT, isText } from '../load.mjs';

const URL_RE = /\b(?:https?|wss?|ftp):\/\/([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(?::(\d{1,5}))?/g;
const IP_RE = /['"`](\d{1,3}(?:\.\d{1,3}){3})(?::\d{1,5})?(?:\/[^'"`]*)?['"`]/g;

// Documentation and schema hosts that appear in nearly every bundle. Listed, never "new".
export const DOC_HOSTS = new Set(['www.w3.org', 'w3.org', 'json-schema.org', 'github.com', 'nodejs.org', 'www.npmjs.com',
  'npmjs.org', 'developer.mozilla.org', 'tools.ietf.org', 'datatracker.ietf.org', 'code.visualstudio.com', 'aka.ms',
  'go.microsoft.com', 'opensource.org', 'www.apache.org', 'spdx.org', 'example.com', 'www.example.com', 'localhost',
  'semver.org', 'mths.be', 'feross.org', 'reactjs.org', 'jquery.com', 'fb.me', 'bit.ly', 'mozilla.org', 'www.gnu.org']);

// Hosts worth a look on first sight: paste and file-drop sites, tunnels, webhooks, blockchain RPC (GlassWorm
// read its command address from a Solana transaction memo), calendar-as-dead-drop.
export const NOTABLE = [
  [/(^|\.)pastebin\.com$|(^|\.)paste\.ee$|(^|\.)hastebin\.com$|(^|\.)rentry\.co$/, 'paste site'],
  [/(^|\.)raw\.githubusercontent\.com$|(^|\.)gist\.githubusercontent\.com$/, 'raw file host'],
  [/(^|\.)transfer\.sh$|(^|\.)file\.io$|(^|\.)0x0\.st$|(^|\.)temp\.sh$/, 'file drop'],
  [/(^|\.)ngrok(-free)?\.(io|app|dev)$|(^|\.)trycloudflare\.com$|(^|\.)serveo\.net$|(^|\.)localtunnel\.me$/, 'tunnel'],
  [/(^|\.)webhook\.site$|(^|\.)requestbin\.|(^|\.)pipedream\.net$|(^|\.)interact\.sh$|(^|\.)oast\./, 'request catcher'],
  [/(^|\.)discord(app)?\.com$/, 'discord (webhooks)'],
  [/(^|\.)api\.telegram\.org$/, 'telegram bot API'],
  [/solana|(^|\.)helius-rpc\.com$|(^|\.)infura\.io$|(^|\.)alchemy(api)?\.io$|(^|\.)quiknode\.pro$|(^|\.)ankr\.com$/, 'blockchain RPC'],
  [/^calendar\.google\.com$|^calendar\.app\.google$/, 'calendar (dead drop)'],
];

const isIp = (h) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) && h.split('.').every((o) => +o <= 255);
const privateIp = (h) => /^(127\.|10\.|192\.168\.|0\.|169\.254\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);

export function collectEndpoints(ext) {
  const hosts = new Map(); // host -> {files:Set, count}
  for (const [name, buf] of ext.files) {
    if (name.startsWith('../')) continue;
    const ext_ = path.extname(name).toLowerCase();
    if (!(CODE_EXT.has(ext_) || ext_ === '.json') || name === 'package.json' || !isText(name, buf)) continue;
    if (/(^|\/)package\.json$/.test(name) || ext_ === '.map') continue;
    const text = buf.toString('utf8');
    const add = (h) => {
      h = h.toLowerCase().replace(/\.$/, '');
      if (!h || h.length > 253 || !/[a-z0-9]/.test(h)) return;
      if (!hosts.has(h)) hosts.set(h, { files: new Set(), count: 0 });
      const e = hosts.get(h); e.files.add(name); e.count++;
    };
    for (const m of text.matchAll(URL_RE)) add(m[1]);
    for (const m of text.matchAll(IP_RE)) if (isIp(m[1])) add(m[1]);
  }
  return hosts;
}

export function ruleEndpoints(ext, ctx = {}) {
  const findings = [];
  const hosts = collectEndpoints(ext);
  ext.endpoints = [...hosts.keys()].sort();
  const pinned = ctx.pinned?.endpoints ? new Set(ctx.pinned.endpoints) : null;
  for (const [h, e] of hosts) {
    const where = [...e.files].slice(0, 3).join(', ');
    const notable = NOTABLE.find(([re]) => re.test(h));
    const ip = isIp(h) && !privateIp(h);
    if (pinned && !pinned.has(h) && !DOC_HOSTS.has(h)) {
      findings.push({ rule: 'new-endpoint', severity: 'review', file: [...e.files][0], line: null,
        detail: `new network host since pinned ${ctx.pinned.version}: ${h}${notable ? ` (${notable[1]})` : ''}${ip ? ' (raw IP)' : ''} in ${where}`,
        data: { host: h, notable: notable?.[1] || null } });
    } else if (notable || ip) {
      findings.push({ rule: 'notable-endpoint', severity: 'review', file: [...e.files][0], line: null,
        detail: `${ip ? 'raw public IP' : notable[1]}: ${h} in ${where}`, data: { host: h } });
    }
  }
  if (pinned) {
    const removed = [...pinned].filter((h) => !hosts.has(h));
    if (removed.length) findings.push({ rule: 'new-endpoint', severity: 'info', file: null, line: null,
      detail: `hosts gone since the pin: ${removed.slice(0, 8).join(', ')}` });
  }
  return findings;
}
