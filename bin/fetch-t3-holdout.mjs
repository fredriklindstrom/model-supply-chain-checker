#!/usr/bin/env node
// F5b (approved by Fredrik 26 Nov 2026): download the 10 held-out extensions as .vsix into fixtures/t3-holdout/.
// Source: the Visual Studio Marketplace's own package endpoint. Never installed. Sizes and sha256 go to sources.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const IDS = ['eamodio.gitlens', 'vscjava.vscode-java-debug', 'dbaeumer.vscode-eslint', 'ms-azuretools.vscode-docker', 'vscjava.vscode-maven',
  'vscjava.vscode-java-test', 'vscjava.vscode-java-dependency', 'vscjava.vscode-java-pack', 'VisualStudioExptTeam.intellicode-api-usage-examples', 'twxs.cmake'];
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'fixtures', 't3-holdout');
fs.mkdirSync(OUT, { recursive: true });
const sources = [];
for (const id of IDS) {
  const q = await fetch('https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json;api-version=7.1-preview.1' },
    body: JSON.stringify({ filters: [{ criteria: [{ filterType: 7, value: id }] }], flags: 0x1 | 0x2 }) });
  const j = await q.json();
  const e = j.results[0].extensions[0];
  const latest = e.versions[0].version;
  const plats = e.versions.filter((v) => v.version === latest).map((v) => v.targetPlatform || 'universal');
  const platform = plats.includes('darwin-arm64') ? 'darwin-arm64' : plats.includes('universal') ? 'universal' : null;
  if (!platform) { console.log(`${id} ${latest}: no darwin-arm64 or universal build (${plats.join(',')}), skipped`); sources.push({ id, version: latest, skipped: `platforms: ${plats.join(',')}` }); continue; }
  const [pub, name] = id.split('.');
  const url = `https://marketplace.visualstudio.com/_apis/public/gallery/publishers/${pub}/vsextensions/${name}/${latest}/vspackage` + (platform === 'universal' ? '' : `?targetPlatform=${platform}`);
  const r = await fetch(url, { headers: { 'Accept-Encoding': 'identity' } });
  if (!r.ok) { console.log(`${id}: HTTP ${r.status}`); sources.push({ id, version: latest, error: `HTTP ${r.status}`, url }); continue; }
  let buf = Buffer.from(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = (await import('node:zlib')).gunzipSync(buf); // the endpoint serves gzip
  if (buf.readUInt32LE(0) !== 0x04034b50) { console.log(`${id}: not a zip`); sources.push({ id, version: latest, error: 'not a zip', url }); continue; }
  const file = `${id}-${latest}${platform === 'universal' ? '' : '@' + platform}.vsix`;
  fs.writeFileSync(path.join(OUT, file), buf);
  const rec = { id, version: latest, platform, url, file, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), downloaded: new Date().toISOString() };
  sources.push(rec);
  console.log(`${id} ${latest} ${platform} ${buf.length} bytes ${rec.sha256.slice(0, 12)}`);
}
fs.writeFileSync(path.join(OUT, 'sources.json'), JSON.stringify(sources, null, 2) + '\n');
