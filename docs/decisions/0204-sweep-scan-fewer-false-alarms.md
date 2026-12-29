# 0204. The sweep's scan: more key formats, fewer false alarms

Status: accepted (2026-12-29)

Extends [0203](0203-worktree-and-branch-sweep.md). Plan: [gaps of the worktree sweep](../plan/worktree-sweep/gaps.md).

## Context

The scan missed common key formats, among them Stripe's. It also kept commits for good over text that publishes nothing new: URLs that test a URL check, and folder names of other repos that are words the target repo already publishes.

## Decision

- **More key formats stop a push**: payment and webhook keys, several service tokens, Google and Slack credentials, chat webhooks and bot tokens, cloud storage keys and JWTs.
- **Another repo's name counts only when it is new to the target repo.** A name that a file on the live default branch already holds as a whole word, in any case, stops nothing. A name that cannot be looked up still does.
- **Two kinds of URL with a password pass**: a host reserved for examples (`example.com`, `.net`, `.org`, `.example`, `.invalid`), and the shape that tests a URL check, with a loopback name as the user and a port or one letter as the password. A second `@` before the path, a `.test` host or a `localhost` host still stops the push.

## Consequences

- A commit can now link the target repo to another one by a word both already use, such as "ported to" followed by that word.
- A JWT or a `sk_test_` key in a test fixture now keeps its commit.
- A repo named after a common word rarely blocks anything.

## Alternatives considered

- Drop names that are ordinary words: needs a word list, and a private repo can have an ordinary name.
- Pass every URL in a test file: a real password pasted into a test is the likely leak.
