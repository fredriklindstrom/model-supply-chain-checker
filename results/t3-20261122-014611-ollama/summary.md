# T3 real-extension scan: t3-20261122-014611-ollama

Reviewer ollama, 20 extensions, 2 passes. Never installed. Pins in this run's own folder only.

| Pass | Extension | Version | Verdict | Wall ms | Wh | Reason |
|---|---|---|---|---|---|---|
| 1 | ms-python.python | 2026.11.2026110601 | REVIEW | 471347 |  | reviewer: Unusual version number and new language model tool activation events warrant manual inspection. |
| 1 | ms-python.vscode-pylance | 2026.4.101 | REVIEW | 66370 |  | reviewer: Encrypted strings and dynamic code execution in the main bundle warrant manual inspection. |
| 1 | ms-python.debugpy | 2026.7.13161024 | REVIEW | 225726 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in bundled/libs/debugpy/_vendored/pydevd/_pydevd_bundle/_debug_adapter/__m |
| 1 | ms-toolsai.jupyter | 2026.6.2026071501 | REVIEW | 325102 |  | reviewer: postinstall hook runs external script; raw IP 3.0.0.0 in Python launcher; invisible unicode in localization files. |
| 1 | ms-vscode.cpptools | 1.35.6 | REFUSED | 342 |  | scanner could not load it: entry too large: extension/LLVM/bin/clang-tidy (84136176 bytes) |
| 1 | ms-toolsai.jupyter-keymap | 1.1.2 | ALLOW | 7005 |  | reviewer: Official Microsoft extension providing Jupyter keymaps; no code execution, network calls, or suspicious behavior detected. |
| 1 | ms-toolsai.jupyter-renderers | 1.3.2025062701 | REVIEW | 73079 |  | reviewer: postinstall hook and computed global lookups in bundled code warrant manual inspection before install. |
| 1 | ritwickdey.LiveServer | 5.7.10 | REVIEW | 85980 |  | rules: notable-endpoint (raw public IP: 70.22.12.182 in node_modules/ips/examples/with-external-ip.js) |
| 1 | GitHub.copilot-chat | 0.48.1 | REVIEW | 102169 |  | reviewer: postinstall hook and raw.githubusercontent.com references warrant manual inspection before installation. |
| 1 | GitHub.copilot | 1.388.0 | REVIEW | 161581 |  | reviewer: Uninstall hook and numerous raw IP endpoints require human review before installation. |
| 1 | esbenp.prettier-vscode | 12.4.0 | ALLOW | 98289 |  | reviewer: Well-known Prettier formatter extension with standard behavior and no suspicious code execution or network activity. |
| 1 | ms-toolsai.vscode-jupyter-cell-tags | 0.1.9 | ALLOW | 36458 |  | reviewer: Official Microsoft extension for Jupyter cell tags with no suspicious code, network, or credential access. |
| 1 | ms-toolsai.vscode-jupyter-slideshow | 0.1.6 | ALLOW | 37809 |  | reviewer: Official Microsoft extension for Jupyter slideshow support with no suspicious network activity or code execution. |
| 1 | ms-python.vscode-python-envs | 1.45.2026112001 | ALLOW | 105916 |  | reviewer: Official Microsoft Python Environments extension with standard behavior and no suspicious code. |
| 1 | ms-vscode.cmake-tools | 1.26.0 | REVIEW | 116187 |  | reviewer: raw.githubusercontent.com host in dist/main.js warrants manual inspection before install. |
| 1 | VisualStudioExptTeam.vscodeintellicode | 1.3.2 | REVIEW | 75225 |  | reviewer: Uninstall hook runs node script; verify its purpose before installing. |
| 1 | ms-vscode.cpptools-themes | 2.0.0 | ALLOW | 16160 |  | reviewer: Official Microsoft theme extension with no executable code, no network calls, and no suspicious behavior. |
| 1 | ms-vscode.cpptools-extension-pack | 1.5.1 | REVIEW | 76773 |  | installs an extension that could not be checked offline ms-vscode.cpptools (REVIEW) |
| 1 | redhat.java | 1.59.2026112008 | REVIEW | 122259 |  | reviewer: Extension fetches remote telemetry configuration from raw.githubusercontent.com, which could allow dynamic behavior changes. |
| 1 | MS-CEINTL.vscode-language-pack-zh-hans | 1.131.2026090407 | ALLOW | 30773 |  | reviewer: Official Microsoft language pack with no executable code, no network calls, and no suspicious behavior. |
| 2 | ms-python.python | 2026.11.2026110601 | REVIEW | 466118 |  | reviewer: Unusual version number and new language model tool activation events warrant human review. |
| 2 | ms-python.vscode-pylance | 2026.4.101 | REVIEW | 66898 |  | reviewer: Encrypted strings and dynamic code execution in the main bundle warrant manual inspection. |
| 2 | ms-python.debugpy | 2026.7.13161024 | REVIEW | 227572 |  | rules: notable-endpoint (raw file host: raw.githubusercontent.com in bundled/libs/debugpy/_vendored/pydevd/_pydevd_bundle/_debug_adapter/__m |
| 2 | ms-toolsai.jupyter | 2026.6.2026071501 | REVIEW | 325449 |  | reviewer: postinstall hook runs npm run download-api and node ./build/ci/postInstall.js, which may fetch external code during installation. |
| 2 | ms-vscode.cpptools | 1.35.6 | REFUSED | 362 |  | scanner could not load it: entry too large: extension/LLVM/bin/clang-tidy (84136176 bytes) |
| 2 | ms-toolsai.jupyter-keymap | 1.1.2 | ALLOW | 6935 |  | reviewer: Official Microsoft extension providing Jupyter keymaps; no code execution, network calls, or suspicious behavior detected. |
| 2 | ms-toolsai.jupyter-renderers | 1.3.2025062701 | REVIEW | 72849 |  | reviewer: postinstall hook and computed global lookups in bundled code warrant manual inspection before install. |
| 2 | ritwickdey.LiveServer | 5.7.10 | REVIEW | 86047 |  | rules: notable-endpoint (raw public IP: 70.22.12.182 in node_modules/ips/examples/with-external-ip.js) |
| 2 | GitHub.copilot-chat | 0.48.1 | REVIEW | 102223 |  | reviewer: postinstall hook and raw.githubusercontent.com references warrant manual inspection before installation. |
| 2 | GitHub.copilot | 1.388.0 | REVIEW | 162425 |  | reviewer: Uninstall hook and numerous raw IP endpoints require human review before installation. |
| 2 | esbenp.prettier-vscode | 12.4.0 | ALLOW | 98155 |  | reviewer: Well-known Prettier formatter extension with standard behavior and no suspicious code execution or network activity. |
| 2 | ms-toolsai.vscode-jupyter-cell-tags | 0.1.9 | ALLOW | 36344 |  | reviewer: Official Microsoft extension for Jupyter cell tags with no suspicious code, network, or credential access. |
| 2 | ms-toolsai.vscode-jupyter-slideshow | 0.1.6 | ALLOW | 37384 |  | reviewer: Official Microsoft extension for Jupyter slideshow support with no suspicious network activity or code execution. |
| 2 | ms-python.vscode-python-envs | 1.45.2026112001 | ALLOW | 106157 |  | reviewer: Official Microsoft Python Environments extension with standard behavior and no suspicious code. |
| 2 | ms-vscode.cmake-tools | 1.26.0 | REVIEW | 116561 |  | reviewer: raw.githubusercontent.com host in dist/main.js warrants manual inspection before install. |
| 2 | VisualStudioExptTeam.vscodeintellicode | 1.3.2 | REVIEW | 75053 |  | reviewer: Uninstall hook runs node script; verify its purpose before installing. |
| 2 | ms-vscode.cpptools-themes | 2.0.0 | ALLOW | 16312 |  | reviewer: Official Microsoft theme extension with no executable code, no network calls, and no suspicious behavior. |
| 2 | ms-vscode.cpptools-extension-pack | 1.5.1 | REVIEW | 77005 |  | installs an extension that could not be checked offline ms-vscode.cpptools (REVIEW) |
| 2 | redhat.java | 1.59.2026112008 | REVIEW | 121952 |  | reviewer: Extension fetches remote telemetry configuration from raw.githubusercontent.com, which could allow dynamic behavior changes. |
| 2 | MS-CEINTL.vscode-language-pack-zh-hans | 1.131.2026090407 | ALLOW | 30703 |  | reviewer: Official Microsoft language pack with no executable code, no network calls, and no suspicious behavior. |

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
