# T3 real-extension scan: t3-only-20261202-203815-ollama

Reviewer ollama, 2 extensions, 2 passes. Never installed. Pins in this run's own folder only.

| Pass | Extension | Version | Verdict | Wall ms | Wh | Reason |
|---|---|---|---|---|---|---|
| 1 | ms-vscode.cpptools | 1.35.6 | REVIEW | 123405 |  | rules: notable-endpoint (raw public IP: 1.0.0.0 in debugAdapters/bin/OpenDebugAD7.deps.json) |
| 1 | ms-vscode.cpptools-extension-pack | 1.5.1 | REVIEW | 206078 |  | installs ms-vscode.cpptools (REVIEW) |
| 2 | ms-vscode.cpptools | 1.35.6 | REVIEW | 61187 |  | rules: notable-endpoint (raw public IP: 1.0.0.0 in debugAdapters/bin/OpenDebugAD7.deps.json) |
| 2 | ms-vscode.cpptools-extension-pack | 1.5.1 | REVIEW | 130848 |  | installs ms-vscode.cpptools (REVIEW) |

## Verdict counts per pass
```
{
  "1": {
    "REVIEW": 2
  },
  "2": {
    "REVIEW": 2
  }
}
```

Any REVIEW or BLOCK on a real extension goes to Fredrik to read before anything is written about it.
