import { describe, expect, it } from "vitest";
import { PrologActionPolicy } from "../../../src/adapters/out/swipl/prolog-action.policy.ts";
import { PrologRules } from "../../../src/adapters/out/swipl/rules.ts";
import { FindAgentUseCase } from "../../../src/core/agent/queries/find-agent/find-agent.use-case.ts";
import { ResolveAddressUseCase } from "../../../src/core/agent/queries/resolve-address/resolve-address.use-case.ts";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { CheckTaskCreationQuery } from "../../../src/core/engine/check-task-creation/check-task-creation.query.ts";
import { CheckTaskCreationUseCase } from "../../../src/core/engine/check-task-creation/check-task-creation.use-case.ts";
import type { AuditEntry } from "../../../src/core/gate/domain/model/audit-entry.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { CheckTaskActionUseCase } from "../../../src/core/task/queries/check-task-action/check-task-action.use-case.ts";
import { FindDelegationFactsUseCase } from "../../../src/core/task/queries/find-delegation-facts/find-delegation-facts.use-case.ts";
import { FindTaskChainUseCase } from "../../../src/core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import { FindThreadTaskUseCase } from "../../../src/core/task/queries/find-thread-task/find-thread-task.use-case.ts";
import { ListTaskEventsOfTypeUseCase } from "../../../src/core/task/queries/list-task-events-of-type/list-task-events-of-type.use-case.ts";
import { engine, RULES_DIR } from "../../prolog.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryTeamRepository } from "../fakes/in-memory-team.repository.ts";
import { setup } from "../task/setup.ts";

const boss = anAgentSpec({ id: "boss" });
const worker = anAgentSpec({
  id: "worker",
  route: "claude-code",
  workspace: "repo",
  bash: ["ls"],
  acceptsTasksFrom: ["*"],
});
const roaming = anAgentSpec({
  ...worker,
  id: "roaming",
  workspaces: ["/repos"],
});
const specs = [boss, worker, roaming];

function creation(tainted = false, budgeted = true) {
  const s = setup();
  // Asked for by the human, so it is not one of the boss's open tasks.
  s.task("a", "working", {
    agent: "boss",
    requestedBy: "human",
    ...(budgeted && { budgetUsd: 6 }),
  });
  const audited: AuditEntry[] = [];
  const find = new FindAgentUseCase({
    find: (id) => specs.find((a) => a.id === id) ?? null,
  });
  const useCase = new CheckTaskCreationUseCase(
    {
      find,
      resolveAddress: new ResolveAddressUseCase(new InMemoryTeamRepository([])),
    },
    {
      checkTaskAction: new CheckTaskActionUseCase(
        s.tasks,
        new ListPendingApprovalsUseCase(s.approvals),
        new ListPendingQuestionsUseCase(s.questions),
        s.holds,
      ),
      resolveTaskWorkspace: {
        execute: ({ workspace }) => (workspace ? { workspace } : {}),
      },
      findDelegationFacts: new FindDelegationFactsUseCase(s.tasks),
      findThreadTask: new FindThreadTaskUseCase(s.tasks),
      listTaskEventsOfType: new ListTaskEventsOfTypeUseCase(s.tasks),
      findTaskChain: new FindTaskChainUseCase(s.tasks),
    },
    { threadMessages: () => [] },
    {
      execute: ({ message }) => ({
        id: message.thread,
        hops: 0,
        turns: 0,
        tainted,
      }),
    },
    new PrologActionPolicy({
      rules: new PrologRules(engine, RULES_DIR),
      agents: () => specs,
    }),
    { audit: (entry) => void audited.push(entry) },
  );
  const check = (to = "worker", taskId = "a") =>
    useCase.execute(new CheckTaskCreationQuery("boss", taskId, to, "do it"));
  return { s, check, audited };
}

describe("CheckTaskCreationUseCase", () => {
  it("allows a subtask that replies to the owner's thread, on the parent's budget", async () => {
    const { check, audited } = creation();
    const result = await check();
    expect(result).toMatchObject({
      decision: "allow",
      task: {
        agent: "worker",
        input: "do it",
        requestedBy: "boss",
        parentTaskId: "a",
        replyThread: "task:a",
      },
    });
    if (result.decision !== "allow") throw new Error("not allowed");
    expect(result.task.budgetUsd).toBeGreaterThan(0);
    expect(result.task.budgetUsd).toBeLessThanOrEqual(6);
    expect(audited).toHaveLength(1);
  });

  it("denies past the open tasks limit, as a refusal that passes", async () => {
    const { s, check } = creation();
    for (const id of ["b", "c", "d", "e"]) {
      s.task(id, "working", { parentTaskId: "a" });
    }
    expect(await check()).toMatchObject({
      decision: "deny",
      rule: "open_tasks/1",
      passes: true,
    });
  });

  it("denies a cycle as a refusal that does not pass", async () => {
    const { s, check } = creation();
    s.task("root", "working", { agent: "worker" });
    s.task("child", "working", { agent: "boss", parentTaskId: "root" });
    expect(await check("worker", "child")).toMatchObject({
      decision: "deny",
      passes: false,
    });
  });

  it.each(["boss", "team:nope"])("denies %s without throwing", async (to) => {
    const { check } = creation();
    expect(await check(to)).toMatchObject({ decision: "deny", passes: false });
  });

  it("denies to act in a task that does not exist", async () => {
    const { check } = creation();
    expect(await check("worker", "gone")).toMatchObject({
      decision: "deny",
      reason: "no task gone",
      passes: false,
    });
  });

  it("gives the repo of the owner's task to an agent that works in others than its own", async () => {
    const { s, check } = creation();
    const inRepo = (workspace: string) => ({
      agent: "boss",
      requestedBy: "human" as const,
      workspace,
    });
    s.task("repo", "working", inRepo("/repos/lib"));
    s.task("far", "working", inRepo("/elsewhere"));
    expect(await check("roaming", "repo")).toMatchObject({
      decision: "allow",
      task: { workspace: "/repos/lib" },
    });
    expect(await check("roaming", "far")).toMatchObject({
      decision: "deny",
      rule: "workspace_allowed/2",
      passes: false,
    });
    const own = await check("worker", "repo");
    expect(own).toMatchObject({ decision: "allow" });
    expect(own).not.toHaveProperty("task.workspace");
  });

  it("asks in a tainted thread", async () => {
    const { check } = creation(true);
    expect(await check()).toMatchObject({
      decision: "ask",
      rule: "tainted_thread/1",
    });
  });

  it("sees the budget a task created before it took", async () => {
    const { s, check } = creation();
    const first = await check();
    if (first.decision !== "allow") throw new Error(first.reason);
    s.apply.execute(
      new ApplyTaskChangesCommand([{ op: "create", id: "b", ...first.task }]),
    );
    expect(await check()).toMatchObject({ decision: "deny", passes: false });
  });

  it("counts the tasks created before it", async () => {
    const { s, check } = creation(false, false);
    for (const id of ["b", "c", "d", "e"]) {
      const result = await check();
      if (result.decision !== "allow") throw new Error(result.reason);
      s.apply.execute(
        new ApplyTaskChangesCommand([{ op: "create", id, ...result.task }]),
      );
    }
    expect(await check()).toMatchObject({ rule: "open_tasks/1" });
  });
});
