# 0216. The gate signs each definition folder once per decision

Date: 2027-01-01. Status: accepted. Amends 0176.

## Context

`test/rules-golden.test.ts` asks the gate about 9000 decisions, one after
another, and took a median of 2.8 minutes in builder tasks. A CPU profile of 50
warm `builder` decisions (load 17, real `agents/` plus the audio fixture
plugin, 31 ms each under the profiler) gave:

- 14.8 ms: the spec cache of 0176, nearly all of it `stat` and `readdir` for
  the signature, the rest the copy per caller.
- 9.7 ms: `PrologRules.load()`, 7.0 of it `loadRuleAssignments`, which reads and
  parses every `rules:` list again.
- 4.7 ms: Prolog, 4.3 of it asserting every agent's facts.

The rules were not consulted again. The signature had 1041 entries of which 593
were distinct: `agentsDir` is also core's `agents/`, and a plugin with core's
server root shares `user/`, so both were walked twice.

## Decision

- `specsSignature` walks each distinct folder once. The inputs are the same, so
  what makes the specs be read again is the same.
- The golden test reads the specs and the `rules:` lists once per gate, with the
  real code, and freezes them. Its folders do not change while it runs. That an
  edit applies on the next decision stays checked by the spec cache, Prolog gate
  and rule assignment tests, which use the real reload.

## Consequences

- A decision of the real gate went from about 24 to about 14 ms (same 50 cases,
  same machine, load 17 to 19), for every agent's tool call.
- Left as they are, because each needs more than a small change in the security
  gate: keeping the `rules:` lists under a signature (it must also cover the
  catalogue and the 2 s margin of 0176), and asserting only the facts that
  changed (a fact left behind would leak into the next decision).
