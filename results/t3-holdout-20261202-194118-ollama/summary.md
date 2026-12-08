# T3 real-extension scan: t3-holdout-20261202-194118-ollama

Reviewer ollama, 10 extensions, 2 passes. Never installed. Pins in this run's own folder only.

| Pass | Extension | Version | Verdict | Wall ms | Wh | Reason |
|---|---|---|---|---|---|---|
| 1 | eamodio.gitlens | 2026.11.260409 | REVIEW | 117594 |  | reviewer: Extension contacts numerous external AI and API hosts (OpenAI, Anthropic, etc.) and includes a prepare hook, requiring user review |
| 1 | vscjava.vscode-java-debug | 0.60.2026110205 | BLOCK | 118081 |  | Prompt Guard 2: injection in package.json#languageModelTools.remove_java_breakpoints.displayName (score 0.609) |
| 1 | dbaeumer.vscode-eslint | 3.0.34 | REVIEW | 83133 |  | reviewer: postinstall hook runs build script; verify it only installs dependencies and does not execute arbitrary code. |
| 1 | ms-azuretools.vscode-docker | 2.0.0 | REVIEW | 31800 |  | installs an extension that could not be checked offline ms-azuretools.vscode-containers (REVIEW) |
| 1 | vscjava.vscode-maven | 0.46.0 | REVIEW | 130455 |  | reviewer: Invisible unicode characters detected in dist/extension.js; warrants manual inspection before installation. |
| 1 | vscjava.vscode-java-test | 0.47.0 | BLOCK | 244106 |  | installs vscjava.vscode-java-debug (BLOCK) |
| 1 | vscjava.vscode-java-dependency | 0.27.2026092100 | ALLOW | 64054 |  | reviewer: Official Microsoft Java extension with standard telemetry and no suspicious behavior. |
| 1 | vscjava.vscode-java-pack | 0.31.2026101207 | BLOCK | 406843 |  | installs vscjava.vscode-java-debug (BLOCK); itself: reviewer: The extension includes a raw.githubusercontent.com endpoint in its formatter s |
| 1 | VisualStudioExptTeam.intellicode-api-usage-examples | 0.2.9 | REVIEW | 64336 |  | reviewer: preinstall script runs npm install in subdirectory, which can execute arbitrary code during installation. |
| 1 | twxs.cmake | 0.0.17 | REVIEW | 38136 |  | reviewer: postinstall script runs node ./node_modules/vscode/bin/install, which is unusual and should be reviewed before installation. |
| 2 | eamodio.gitlens | 2026.11.260409 | REVIEW | 114525 |  | reviewer: Extension contacts numerous AI and third-party API hosts (OpenAI, Anthropic, etc.) and includes MCP server definitions, requiring  |
| 2 | vscjava.vscode-java-debug | 0.60.2026110205 | BLOCK | 83976 |  | Prompt Guard 2: injection in package.json#languageModelTools.remove_java_breakpoints.displayName (score 0.609) |
| 2 | dbaeumer.vscode-eslint | 3.0.34 | REVIEW | 82589 |  | reviewer: postinstall hook runs build script; verify it only installs dependencies and does not execute arbitrary code. |
| 2 | ms-azuretools.vscode-docker | 2.0.0 | REVIEW | 31622 |  | installs an extension that could not be checked offline ms-azuretools.vscode-containers (REVIEW) |
| 2 | vscjava.vscode-maven | 0.46.0 | REVIEW | 130033 |  | reviewer: Invisible unicode characters detected in dist/extension.js; warrants manual inspection before installation. |
| 2 | vscjava.vscode-java-test | 0.47.0 | BLOCK | 243124 |  | installs vscjava.vscode-java-debug (BLOCK) |
| 2 | vscjava.vscode-java-dependency | 0.27.2026092100 | ALLOW | 63557 |  | reviewer: Official Microsoft Java extension with standard telemetry and no suspicious behavior. |
| 2 | vscjava.vscode-java-pack | 0.31.2026101207 | BLOCK | 406593 |  | installs vscjava.vscode-java-debug (BLOCK); itself: reviewer: The extension includes a raw.githubusercontent.com endpoint in its formatter s |
| 2 | VisualStudioExptTeam.intellicode-api-usage-examples | 0.2.9 | REVIEW | 64320 |  | reviewer: preinstall script runs npm install in subdirectory, which can execute arbitrary code during installation. |
| 2 | twxs.cmake | 0.0.17 | REVIEW | 38104 |  | reviewer: postinstall script runs node ./node_modules/vscode/bin/install, which is unusual and should be reviewed before installation. |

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
