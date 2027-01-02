Add each finding to your file as soon as you have it, so a timeout loses nothing.

```
### <prefix>-<n> <title>
Area: | Severity guess: critical|major|minor | Confidence: 0-100 | Security: yes|no
Place: path:line
Trigger: exact steps or input
Happens:
Should happen: and why (doc, decision, or plain sense)
Cheapest proof: command, query or test
```

- **Id:** `<prefix>` is the id prefix of your item; `<n>` counts from 1. Every later step names the finding so.
- **Trigger:** every trigger you know, not only the first. A fix covers what the report says.
- **Cheapest proof:** prefer a command, a query or a dry run to a new test.
- **Confidence:** lower when "should happen" rests on plain sense alone.
- **Not bugs:** typos in tests, missing coverage, style, or a feature nobody built. Anything an accepted decision covers: if the code follows a decision that looks harmful, say so in one line after the findings, not as a finding.

End the file with `## Not reached`: the areas, paths and situations you did not look at. The next round starts there.
