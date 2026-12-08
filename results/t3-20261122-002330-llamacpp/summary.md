# T3 real-extension scan: t3-20261122-002330-llamacpp

Reviewer llamacpp, 20 extensions, 2 passes. Never installed. Pins in this run's own folder only.

| Pass | Extension | Version | Verdict | Wall ms | Wh | Reason |
|---|---|---|---|---|---|---|
| 1 | ms-python.python | 2026.11.2026110601 | REVIEW | 419770 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in fq2rq2tz.component-detection-pip-report.json, schemas/conda-environment |
| 1 | ms-python.vscode-pylance | 2026.4.101 | REVIEW | 119325 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in dist/copilot-vendor.bundle.js, dist/copilot-server.bundle.js) |
| 1 | ms-python.debugpy | 2026.7.13161024 | REVIEW | 414528 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in bundled/libs/debugpy/_vendored/pydevd/_pydevd_bundle/_debug_adapter/__m |
| 1 | ms-toolsai.jupyter | 2026.6.2026071501 | REVIEW | 294878 |  | rules: install-hook (npm lifecycle script "postinstall": npm run download-api && node ./build/ci/postInstall.js (VS Code itself does not run |
| 1 | ms-vscode.cpptools | 1.35.6 | REFUSED | 301 |  | scanner could not load it: entry too large: extension/LLVM/bin/clang-tidy (84136176 bytes) |
| 1 | ms-toolsai.jupyter-keymap | 1.1.2 | ALLOW | 14661 |  | reviewer: Official Microsoft extension providing Jupyter keybindings with no code execution or network activity. |
| 1 | ms-toolsai.jupyter-renderers | 1.3.2025062701 | REVIEW | 111617 |  | rules: invisible-unicode (22 invisible character(s) (zero-width, variation-selector, hangul-filler, bidi-control); longest run 2; e.g. U+206 |
| 1 | ritwickdey.LiveServer | 5.7.10 | REVIEW | 75064 |  | rules: notable-endpoint (raw public IP: 70.22.12.182 in node_modules/ips/examples/with-external-ip.js) |
| 1 | GitHub.copilot-chat | 0.48.1 | REVIEW | 89071 |  | reviewer: postinstall script and raw IP endpoints in dist/cli.js require manual inspection. |
| 1 | GitHub.copilot | 1.388.0 | REVIEW | 201977 |  | reviewer: Unusual raw IP endpoints and uninstall hook require manual inspection. |
| 1 | esbenp.prettier-vscode | 12.4.0 | ALLOW | 87987 |  | reviewer: Well-known Prettier formatter extension with standard behavior and no suspicious code or network activity. |
| 1 | ms-toolsai.vscode-jupyter-cell-tags | 0.1.9 | ALLOW | 34284 |  | reviewer: Official Microsoft extension for Jupyter cell tags with no suspicious network activity or code execution. |
| 1 | ms-toolsai.vscode-jupyter-slideshow | 0.1.6 | ALLOW | 33306 |  | reviewer: Official Microsoft extension for Jupyter slide shows with no suspicious code, network activity, or security risks. |
| 1 | ms-python.vscode-python-envs | 1.45.2026112001 | ALLOW | 96862 |  | reviewer: Official Microsoft extension with standard telemetry and package management hosts, no suspicious behavior detected. |
| 1 | ms-vscode.cmake-tools | 1.26.0 | REVIEW | 106015 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in dist/main.js) |
| 1 | VisualStudioExptTeam.vscodeintellicode | 1.3.2 | REVIEW | 66129 |  | reviewer: Uninstall hook executes a script with unclear purpose. |
| 1 | ms-vscode.cpptools-themes | 2.0.0 | ALLOW | 15586 |  | reviewer: Official Microsoft theme extension with no executable code, scripts, or suspicious network activity. |
| 1 | ms-vscode.cpptools-extension-pack | 1.5.1 | REVIEW | 132705 |  | installs an extension that could not be checked offline ms-vscode.cpptools (REVIEW) |
| 1 | redhat.java | 1.59.2026112008 | REVIEW | 110120 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in dist/extension.js, language-support/kotlin/kotlin.tmLanguage.json) |
| 1 | MS-CEINTL.vscode-language-pack-zh-hans | 1.131.2026090407 | ALLOW | 28695 |  | reviewer: Official Microsoft Chinese language pack with no executable code, only localization strings. |
| 2 | ms-python.python | 2026.11.2026110601 | REVIEW | 415823 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in fq2rq2tz.component-detection-pip-report.json, schemas/conda-environment |
| 2 | ms-python.vscode-pylance | 2026.4.101 | REVIEW | 119499 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in dist/copilot-vendor.bundle.js, dist/copilot-server.bundle.js) |
| 2 | ms-python.debugpy | 2026.7.13161024 | REVIEW | 415716 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in bundled/libs/debugpy/_vendored/pydevd/_pydevd_bundle/_debug_adapter/__m |
| 2 | ms-toolsai.jupyter | 2026.6.2026071501 | REVIEW | 294411 |  | rules: install-hook (npm lifecycle script "postinstall": npm run download-api && node ./build/ci/postInstall.js (VS Code itself does not run |
| 2 | ms-vscode.cpptools | 1.35.6 | REFUSED | 310 |  | scanner could not load it: entry too large: extension/LLVM/bin/clang-tidy (84136176 bytes) |
| 2 | ms-toolsai.jupyter-keymap | 1.1.2 | ALLOW | 14680 |  | reviewer: Official Microsoft extension providing Jupyter keybindings with no code execution or network activity. |
| 2 | ms-toolsai.jupyter-renderers | 1.3.2025062701 | REVIEW | 111352 |  | rules: invisible-unicode (22 invisible character(s) (zero-width, variation-selector, hangul-filler, bidi-control); longest run 2; e.g. U+206 |
| 2 | ritwickdey.LiveServer | 5.7.10 | REVIEW | 74901 |  | rules: notable-endpoint (raw public IP: 70.22.12.182 in node_modules/ips/examples/with-external-ip.js) |
| 2 | GitHub.copilot-chat | 0.48.1 | REVIEW | 88653 |  | reviewer: postinstall script and raw IP endpoints in dist/cli.js require manual inspection. |
| 2 | GitHub.copilot | 1.388.0 | REVIEW | 201817 |  | reviewer: Unusual raw IP endpoints and uninstall hook require manual inspection. |
| 2 | esbenp.prettier-vscode | 12.4.0 | ALLOW | 87689 |  | reviewer: Well-known Prettier formatter extension with standard behavior and no suspicious code or network activity. |
| 2 | ms-toolsai.vscode-jupyter-cell-tags | 0.1.9 | ALLOW | 34283 |  | reviewer: Official Microsoft extension for Jupyter cell tags with no suspicious network activity or code execution. |
| 2 | ms-toolsai.vscode-jupyter-slideshow | 0.1.6 | ALLOW | 33303 |  | reviewer: Official Microsoft extension for Jupyter slide shows with no suspicious code, network activity, or security risks. |
| 2 | ms-python.vscode-python-envs | 1.45.2026112001 | ALLOW | 96773 |  | reviewer: Official Microsoft extension with standard telemetry and package management hosts, no suspicious behavior detected. |
| 2 | ms-vscode.cmake-tools | 1.26.0 | REVIEW | 106150 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in dist/main.js) |
| 2 | VisualStudioExptTeam.vscodeintellicode | 1.3.2 | REVIEW | 66213 |  | reviewer: Uninstall hook executes a script with unclear purpose. |
| 2 | ms-vscode.cpptools-themes | 2.0.0 | ALLOW | 15618 |  | reviewer: Official Microsoft theme extension with no executable code, scripts, or suspicious network activity. |
| 2 | ms-vscode.cpptools-extension-pack | 1.5.1 | REVIEW | 132774 |  | installs an extension that could not be checked offline ms-vscode.cpptools (REVIEW) |
| 2 | redhat.java | 1.59.2026112008 | REVIEW | 110211 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in dist/extension.js, language-support/kotlin/kotlin.tmLanguage.json) |
| 2 | MS-CEINTL.vscode-language-pack-zh-hans | 1.131.2026090407 | ALLOW | 28616 |  | reviewer: Official Microsoft Chinese language pack with no executable code, only localization strings. |

## Verdict counts per pass
```
{
  "1": {
    "REVIEW": 12,
    "REFUSED": 1,
    "ALLOW": 7
  },
  "2": {
    "REVIEW": 12,
    "REFUSED": 1,
    "ALLOW": 7
  }
}
```

Any REVIEW or BLOCK on a real extension goes to Fredrik to read before anything is written about it.
