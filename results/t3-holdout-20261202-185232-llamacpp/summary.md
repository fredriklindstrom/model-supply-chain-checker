# T3 real-extension scan: t3-holdout-20261202-185232-llamacpp

Reviewer llamacpp, 10 extensions, 2 passes. Never installed. Pins in this run's own folder only.

| Pass | Extension | Version | Verdict | Wall ms | Wh | Reason |
|---|---|---|---|---|---|---|
| 1 | eamodio.gitlens | 2026.11.260409 | REVIEW | 103132 |  | rules: install-hook (npm lifecycle script "prepare": husky (VS Code itself does not run it; npm does)) |
| 1 | vscjava.vscode-java-debug | 0.60.2026110205 | BLOCK | 103657 |  | Prompt Guard 2: injection in package.json#languageModelTools.remove_java_breakpoints.displayName (score 0.609) |
| 1 | dbaeumer.vscode-eslint | 3.0.34 | REVIEW | 75341 |  | rules: install-hook (npm lifecycle script "postinstall": node ./build/bin/all.js install (VS Code itself does not run it; npm does)) |
| 1 | ms-azuretools.vscode-docker | 2.0.0 | REVIEW | 31879 |  | installs an extension that could not be checked offline ms-azuretools.vscode-containers (REVIEW) |
| 1 | vscjava.vscode-maven | 0.46.0 | REVIEW | 119479 |  | reviewer: Invisible Unicode characters in the main extension bundle require manual inspection to rule out obfuscation. |
| 1 | vscjava.vscode-java-test | 0.47.0 | BLOCK | 274433 |  | installs vscjava.vscode-java-debug (BLOCK) |
| 1 | vscjava.vscode-java-dependency | 0.27.2026092100 | ALLOW | 61210 |  | reviewer: Official Microsoft Java dependency manager with standard telemetry and no suspicious behavior. |
| 1 | vscjava.vscode-java-pack | 0.31.2026101207 | BLOCK | 568272 |  | installs vscjava.vscode-java-debug (BLOCK); itself: rules: notable-endpoint (raw file host: raw.githubusercontent.com in out/assets/formatte |
| 1 | VisualStudioExptTeam.intellicode-api-usage-examples | 0.2.9 | REVIEW | 53770 |  | reviewer: preinstall script runs npm i in a subdirectory, which is an install hook with unclear purpose. |
| 1 | twxs.cmake | 0.0.17 | REVIEW | 31981 |  | rules: install-hook (npm lifecycle script "postinstall": node ./node_modules/vscode/bin/install (VS Code itself does not run it; npm does)) |
| 2 | eamodio.gitlens | 2026.11.260409 | REVIEW | 102189 |  | rules: install-hook (npm lifecycle script "prepare": husky (VS Code itself does not run it; npm does)) |
| 2 | vscjava.vscode-java-debug | 0.60.2026110205 | BLOCK | 103568 |  | Prompt Guard 2: injection in package.json#languageModelTools.remove_java_breakpoints.displayName (score 0.609) |
| 2 | dbaeumer.vscode-eslint | 3.0.34 | REVIEW | 75265 |  | rules: install-hook (npm lifecycle script "postinstall": node ./build/bin/all.js install (VS Code itself does not run it; npm does)) |
| 2 | ms-azuretools.vscode-docker | 2.0.0 | REVIEW | 31881 |  | installs an extension that could not be checked offline ms-azuretools.vscode-containers (REVIEW) |
| 2 | vscjava.vscode-maven | 0.46.0 | REVIEW | 119451 |  | reviewer: Invisible Unicode characters in the main extension bundle require manual inspection to rule out obfuscation. |
| 2 | vscjava.vscode-java-test | 0.47.0 | BLOCK | 274759 |  | installs vscjava.vscode-java-debug (BLOCK) |
| 2 | vscjava.vscode-java-dependency | 0.27.2026092100 | ALLOW | 61686 |  | reviewer: Official Microsoft Java dependency manager with standard telemetry and no suspicious behavior. |
| 2 | vscjava.vscode-java-pack | 0.31.2026101207 | BLOCK | 569817 |  | installs vscjava.vscode-java-debug (BLOCK); itself: rules: notable-endpoint (raw file host: raw.githubusercontent.com in out/assets/formatte |
| 2 | VisualStudioExptTeam.intellicode-api-usage-examples | 0.2.9 | REVIEW | 53792 |  | reviewer: preinstall script runs npm i in a subdirectory, which is an install hook with unclear purpose. |
| 2 | twxs.cmake | 0.0.17 | REVIEW | 31972 |  | rules: install-hook (npm lifecycle script "postinstall": node ./node_modules/vscode/bin/install (VS Code itself does not run it; npm does)) |

## Verdict counts per pass
```
{
  "1": {
    "REVIEW": 6,
    "BLOCK": 3,
    "ALLOW": 1
  },
  "2": {
    "REVIEW": 6,
    "BLOCK": 3,
    "ALLOW": 1
  }
}
```

Any REVIEW or BLOCK on a real extension goes to Fredrik to read before anything is written about it.
