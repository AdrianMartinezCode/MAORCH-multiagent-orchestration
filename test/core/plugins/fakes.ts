import type { AnnounceEndedThreadsCommand } from "../../../src/core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import type { AnnounceEndedThreadsPort } from "../../../src/core/message/ports/in/announce-ended-threads.port.ts";
import type { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type { RecordTaskEventCommand } from "../../../src/core/task/commands/record-task-event/record-task-event.command.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskChangeResult } from "../../../src/core/task/domain/model/task-change.ts";
import type { ApplyTaskChangesPort } from "../../../src/core/task/ports/in/apply-task-changes.port.ts";
import type { ListTasksPort } from "../../../src/core/task/ports/in/list-tasks.port.ts";
import type { RecordTaskEventPort } from "../../../src/core/task/ports/in/record-task-event.port.ts";
import type { ListTasksQuery } from "../../../src/core/task/queries/list-tasks/list-tasks.query.ts";
import type { Inspection } from "../../../src/features/plugins/domain/model/inspection.ts";
import type {
  LandingCheck,
  LandingFact,
} from "../../../src/features/plugins/domain/model/landing.ts";
import type {
  PluginEntry,
  RepoPresence,
  Trust,
} from "../../../src/features/plugins/domain/model/plugin.ts";
import type { TemplateFile } from "../../../src/features/plugins/domain/model/scaffold.ts";
import type { PluginEntryRepository } from "../../../src/features/plugins/ports/out/plugin-entry.repository.ts";
import type { PluginLandingGateway } from "../../../src/features/plugins/ports/out/plugin-landing.gateway.ts";
import type { PluginSourceReader } from "../../../src/features/plugins/ports/out/plugin-source.reader.ts";

export function anEntry(over: Partial<PluginEntry> = {}): PluginEntry {
  return {
    id: "audio",
    path: "/home/u/audio",
    enabled: true,
    trustedHash: "",
    workspaces: ["/home/u/audio"],
    addedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

export class FakeEntries implements PluginEntryRepository {
  constructor(
    public entries: PluginEntry[] = [],
    private readonly log: string[] = [],
  ) {}

  read(): PluginEntry[] {
    return [...this.entries];
  }

  write(entries: PluginEntry[]): void {
    this.log.push("write");
    this.entries = entries;
  }
}

export class FakeSource implements PluginSourceReader {
  there = true;
  gitRepo = true;
  home = true;
  found: RepoPresence = { repo: true, manifest: true };
  trust: Trust = "none";
  inspection: Inspection = {
    manifest: { id: "audio", name: "Audio", version: "1" },
    agents: ["audio.mixer"],
    teams: [],
    workflows: [],
    skills: [],
    rules: [],
    errors: [],
  };
  files: TemplateFile[] = [{ path: "plugin.md", content: "id: my-project\n" }];
  rules: Record<string, unknown> = { some_rule: {} };
  readonly inspected: [string, string, string][] = [];

  exists(): boolean {
    return this.there;
  }
  presence(): RepoPresence {
    return this.found;
  }
  isGitRepo(): boolean {
    return this.gitRepo;
  }
  insideHome(): boolean {
    return this.home;
  }
  manifest() {
    return { id: "audio", name: "Audio", version: "1" };
  }
  pinned() {
    return { files: ["agents/mixer/agent.ts"], hash: "abc" };
  }
  trustOf(): Trust {
    return this.trust;
  }
  inspect(repo: string, serverRoot: string, trustedHash: string): Inspection {
    this.inspected.push([repo, serverRoot, trustedHash]);
    return this.inspection;
  }
  template(): TemplateFile[] {
    return this.files;
  }
  catalogue(): Record<string, unknown> {
    return this.rules;
  }
}

/** Every check passes unless a fact is replaced. */
export class FakeLandingGateway implements PluginLandingGateway {
  sourceHead: string | undefined = "s1";
  current = "main";
  status = "";
  isFastForward = true;
  path = ".agentbus/plugin.md";
  noBranch: string | null = null;
  readonly calls: string[] = [];

  taskBranch(agentId: string, threadId: string): string {
    if (this.noBranch) throw new Error(this.noBranch);
    return `task/${agentId}/${threadId}`;
  }
  branchHead(): string | undefined {
    return this.sourceHead;
  }
  head(): string {
    this.calls.push("head");
    return "h0";
  }
  read(check: LandingCheck): LandingFact {
    this.calls.push(check);
    switch (check) {
      case "source":
        return { check, head: this.sourceHead };
      case "branch":
        return { check, current: this.current };
      case "clean":
        return { check, status: this.status };
      case "fast_forward":
        return { check, fastForward: this.isFastForward };
      case "paths":
        return {
          check,
          changes: [
            {
              oldMode: "000000",
              newMode: "100644",
              path: this.path,
              covered: false,
            },
          ],
        };
    }
  }
  fastForward(_checkout: string, sha: string): void {
    this.calls.push(`fastForward ${sha}`);
  }
}

export class RecordingTaskEvents implements RecordTaskEventPort {
  readonly recorded: RecordTaskEventCommand[] = [];

  constructor(private readonly log: string[] = []) {}

  execute(command: RecordTaskEventCommand): void {
    this.log.push("record");
    this.recorded.push(command);
  }
}

export class StubListTasks implements ListTasksPort {
  readonly asked: ListTasksQuery[] = [];

  constructor(public tasks: Task[] = []) {}

  execute(query: ListTasksQuery): Task[] {
    this.asked.push(query);
    return this.tasks;
  }
}

export class StubApplyTaskChanges implements ApplyTaskChangesPort {
  readonly applied: ApplyTaskChangesCommand[] = [];
  result: TaskChangeResult = { queued: [], cancelled: [] };

  constructor(private readonly log: string[] = []) {}

  execute(command: ApplyTaskChangesCommand): TaskChangeResult {
    this.log.push("apply");
    this.applied.push(command);
    return this.result;
  }
}

export class RecordingAnnounce implements AnnounceEndedThreadsPort {
  readonly announced: AnnounceEndedThreadsCommand[] = [];

  constructor(private readonly log: string[] = []) {}

  execute(command: AnnounceEndedThreadsCommand): void {
    this.log.push("announce");
    this.announced.push(command);
  }
}
