`bugs.md` in the hunt's folder. First line `Critical: n, major: n, minor: n`. Then one block per root cause, critical first:

```
### B-01 <title>
Severity: critical|major|minor | Status: open|picked|fixed|parked|returned | Security: yes|no
<the original finding in full, with every trigger>
Merged ids: <ids or none>
Verdict: <the verdict line>
Proof: <command, or branch:file, or the whole text of a test that was not committed>
Package: <branch or none>
```

Findings `not reproduced` (with what was tried) or `accepted by` a decision are listed apart after the blocks, neither ranked nor fixed.
