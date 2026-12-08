// Rule: install, uninstall and activation hooks.
// Facts the severity rests on:
//  - VS Code does NOT run npm lifecycle scripts (preinstall/install/postinstall) when it installs a .vsix.
//    They run if anyone npm-installs the package or a bundled dependency, so they are a review item, not a block.
//  - VS Code DOES run the `vscode:uninstall` script (in Node) after an extension is uninstalled.
//  - activationEvents "*" starts the extension on every window, before the user touches it.
//    "onStartupFinished" is the same, slightly later.
const LIFECYCLE = ['preinstall', 'install', 'postinstall', 'prepare', 'preuninstall', 'uninstall', 'postuninstall'];

export function ruleHooks(ext) {
  const findings = [];
  const m = ext.manifest;
  const scripts = m.scripts || {};
  for (const k of LIFECYCLE) {
    if (scripts[k]) findings.push({
      rule: 'install-hook', severity: 'review', file: 'package.json', line: null,
      detail: `npm lifecycle script "${k}": ${String(scripts[k]).slice(0, 200)} (VS Code itself does not run it; npm does)`,
      data: { script: k, command: scripts[k] },
    });
  }
  if (scripts['vscode:uninstall']) findings.push({
    rule: 'install-hook', severity: 'review', file: 'package.json', line: null,
    detail: `"vscode:uninstall" runs in Node after the extension is removed: ${String(scripts['vscode:uninstall']).slice(0, 200)}`,
    data: { script: 'vscode:uninstall', command: scripts['vscode:uninstall'] },
  });
  const ev = Array.isArray(m.activationEvents) ? m.activationEvents : [];
  if (ev.includes('*')) findings.push({
    rule: 'activation-hook', severity: 'review', file: 'package.json', line: null,
    detail: 'activationEvents "*": runs on every VS Code window at startup, before any user action',
    data: { event: '*' },
  });
  else if (ev.includes('onStartupFinished')) findings.push({
    rule: 'activation-hook', severity: 'info', file: 'package.json', line: null,
    detail: 'activationEvents "onStartupFinished": runs shortly after every startup',
    data: { event: 'onStartupFinished' },
  });
  // Bundled dependencies with their own install scripts (npm would run them; VS Code would not).
  for (const [name, buf] of ext.files) {
    if (!/(^|\/)node_modules\/(@[^/]+\/)?[^/]+\/package\.json$/.test(name)) continue;
    let pj; try { pj = JSON.parse(buf.toString('utf8')); } catch { continue; }
    const s = pj.scripts || {};
    const hit = ['preinstall', 'install', 'postinstall'].filter((k) => s[k]);
    if (hit.length) findings.push({
      rule: 'install-hook', severity: 'info', file: name, line: null,
      detail: `bundled dependency ${pj.name || '?'} has ${hit.join(', ')}: ${String(s[hit[0]]).slice(0, 120)}`,
      data: { dependency: pj.name, scripts: hit },
    });
  }
  return findings;
}
