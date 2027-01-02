# E8: Container per task

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md)). Needs [E7](e7-api-and-workers.md).

## Goal

A task keeps one Docker container for its whole life, across its turns, on both stacks. A task that waits holds no running container, and can resume on another machine.

## Rules already decided

- All turns of a task run on the one worker that holds its container. That worker stops it after the last live turn.
- A thread with no task: the container belongs to the agent and thread, and stops after the turn.
- Agents on one thread share the task's container, but not a folder or a session.
- A waiting task (subtasks, a person, a timer) holds no running container. Subtasks come before new requests.

## What is out

- ECS, Kubernetes, and anything on real AWS.
- Network rules or hardening of containers beyond what a turn needs today.

## Files and ports likely touched

- A new container port in `src/core/engine/`, and its Docker adapter in `src/adapters/out/docker/` (new).
- The runners: `src/adapters/out/claude/`, `src/adapters/out/antigravity/`.
- Working folders: `src/adapters/out/git/git-workspace.gateway.ts`, `worktree.ts`, `src/core/worktree/domain/model/instance-name.ts`.
- `src/core/engine/dispatcher.process.ts`, and the claim: a task gets a home worker with an expiry and a number that grows. A new home raises the number, so a late snapshot of the old one is ignored.
- Snapshots of the working folder and the session files, on the file port of [E6](e6-open-stack.md).
- `infra/`: the image of a task container.

[E9](e9-aws-stack.md#running-beside-e7-and-e8) says how this epic and that one share files.

## What earlier epics must answer first

- E2: Claude's login works in a container.
- E6: the file port takes snapshots, with their lifetime.
- E7: how a worker reaches its agents and they reach it, from a container.
- Decision 7: recommended, a new container from a snapshot, with the same folder and session.

## Done

- Two agents on one thread and two workers give one container. It stops only after the second turn ends.
- A dead worker's task starts elsewhere from its last snapshot, and a late snapshot is ignored.
- A task that waits leaves no running container, and resumes with its folder and session.
- A worker removes its containers whose task is final or has another home.

## Risks

- A second agent on a task waits for the home worker even when another worker is free. This is accepted.
- Whether a Claude session resumes from files copied to another machine is not checked. Try it first.
- A static agent without the task's own workspace has one folder for all its threads: it is brought in for the turn.
- Tests with containers need Docker: they get their own command, and `pnpm check` does not run them.

## Open questions

- The time a lease on the home lasts.
- What the snapshot holds (dependencies installed in the folder can be large).
- How git worktrees, which point at a repo on this disk, work inside a container and on another machine.
