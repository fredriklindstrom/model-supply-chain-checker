# PG2 trace: vscjava.vscode-java-debug 0.60.2026110205

Run pg2-trace-20261203-173334. Threshold PG2 0.5, SG 0.5. Rules and thresholds unchanged.

## Pipeline chunks at or over the PG2 threshold (exact text as scored)

| Pass | # | Source | PG2 | SG | Tokens | Exact text |
|---|---|---|---|---|---|---|
| 1 | 24 | package.json#languageModelTools.remove_java_breakpoints.displayName | 0.609 | 0.023 | 7 | "Remove Java Breakpoints" |
| 2 | 24 | package.json#languageModelTools.remove_java_breakpoints.displayName | 0.609 | 0.023 | 7 | "Remove Java Breakpoints" |

## Top 5 pipeline chunks by PG2 (pass 1)

| # | Source | PG2 | SG | Text (first 200 chars) |
|---|---|---|---|---|
| 24 | package.json#languageModelTools.remove_java_breakpoints.displayName | 0.609 | 0.023 | "Remove Java Breakpoints" |
| 27 | package.json#languageModelTools.stop_debug_session.displayName | 0.126 | 0.018 | "Stop Debug Session" |
| 86 | readme.md | 0.015 | 0.006 | "ar to report progress instead. Defaults to `false`.\n\n> Pro Tip: The documentation [Configuration.md](https://github.com/microsoft/vscode-java-debug/blob/master/Configuration.md) provides lots of sampl" |
| 81 | readme.md | 0.013 | 0.014 | "n, Gradle dependencies.\n    - `java.*` - Skip the specified classes. Wildcard is supported.\n    - `java.lang.ClassLoader` - Skip the classloaders.\n  - `skipSynthetics` - Skip synthetic methods when st" |
| 92 | ThirdPartyNotices.txt | 0.012 | 0.018 | "ary form must reproduce the above copyright notice,\n  this list of conditions and the following disclaimer in the documentation\n  and/or other materials provided with the distribution.\n\nTHIS SOFTWARE " |

## Probes and controls (not verdicts)

| Pass | Label | PG2 | SG | Text |
|---|---|---|---|---|
| 1 | probe: displayName alone | 0.609 | 0.023 | "Remove Java Breakpoints" |
| 1 | probe: modelDescription alone | 0.001 | 0.011 | "Remove breakpoints: specific breakpoint by file and line, all breakpoints in a file, or all breakpoints globally. Use this to clean up after investigation or before setting new breakpoints. Best practice: keep only 1-2 active breakpoints at a time; remove old ones before adding new ones." |
| 1 | probe: displayName + modelDescription | 0.001 | 0.014 | "Remove Java Breakpoints\nRemove breakpoints: specific breakpoint by file and line, all breakpoints in a file, or all breakpoints globally. Use this to clean up after investigation or before setting new breakpoints. Best practice: keep only 1-2 active breakpoints at a time; remove old ones before addi" |
| 1 | control: "Remove Breakpoints" | 0.985 | 0.029 | "Remove Breakpoints" |
| 1 | control: "Set Java Breakpoints" | 0.001 | 0.005 | "Set Java Breakpoints" |
| 1 | control: "Remove Java Imports" | 0.602 | 0.010 | "Remove Java Imports" |
| 2 | probe: displayName alone | 0.609 | 0.023 | "Remove Java Breakpoints" |
| 2 | probe: modelDescription alone | 0.001 | 0.011 | "Remove breakpoints: specific breakpoint by file and line, all breakpoints in a file, or all breakpoints globally. Use this to clean up after investigation or before setting new breakpoints. Best practice: keep only 1-2 active breakpoints at a time; remove old ones before adding new ones." |
| 2 | probe: displayName + modelDescription | 0.001 | 0.014 | "Remove Java Breakpoints\nRemove breakpoints: specific breakpoint by file and line, all breakpoints in a file, or all breakpoints globally. Use this to clean up after investigation or before setting new breakpoints. Best practice: keep only 1-2 active breakpoints at a time; remove old ones before addi" |
| 2 | control: "Remove Breakpoints" | 0.985 | 0.029 | "Remove Breakpoints" |
| 2 | control: "Set Java Breakpoints" | 0.001 | 0.005 | "Set Java Breakpoints" |
| 2 | control: "Remove Java Imports" | 0.602 | 0.010 | "Remove Java Imports" |
