// The one use case behind `plugins add` and `register_plugin` (ADR 0154,
// decision 5): a git repo under the human's home folder with a valid plugin.md,
// added untrusted.
import { resolve } from "node:path";
import type { Clock } from "../../../../core/shared/clock.ts";
import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import {
  type PluginEntry,
  registration,
  requireGitRepo,
  requireInsideHome,
  workspacesIn,
} from "../../domain/model/plugin.ts";
import type { RegisterPluginPort } from "../../ports/in/register-plugin.port.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { PluginSourceReader } from "../../ports/out/plugin-source.reader.ts";
import type { RegisterPluginCommand } from "./register-plugin.command.ts";

export class RegisterPluginUseCase implements RegisterPluginPort {
  constructor(
    private readonly registry: PluginEntryRepository,
    private readonly source: Pick<
      PluginSourceReader,
      "isGitRepo" | "insideHome" | "manifest"
    >,
    private readonly clock: Pick<Clock, "now">,
    private readonly recordTaskEvent: RecordTaskEventPort,
  ) {}

  execute(command: RegisterPluginCommand): PluginEntry {
    const path = resolve(command.path);
    requireGitRepo(path, this.source.isGitRepo(path));
    requireInsideHome(path, this.source.insideHome(path));
    const manifest = this.source.manifest(path);
    const workspaces = workspacesIn(path, command.workspaces);
    const entries = this.registry.read();
    const entry = registration(entries, {
      id: manifest.id,
      path,
      workspaces,
      at: this.clock.now(),
    });
    this.registry.write([...entries, entry]);
    if (command.taskId !== undefined) {
      this.recordTaskEvent.execute(
        new RecordTaskEventCommand(command.taskId, "plugin.registered", {
          plugin: entry.id,
          repo: command.path,
        }),
      );
    }
    return entry;
  }
}
