// What loading the plugin of a registered id or a repo path would say, without
// registering anything. Code the human has not trusted shows as an error, as it
// does once registered.
import { resolve } from "node:path";
import {
  requireTarget,
  type Validation,
  validationOf,
  withWorkflows,
} from "../../domain/model/validation.ts";
import type { ValidatePluginPort } from "../../ports/in/validate-plugin.port.ts";
import type { CoreAgentReader } from "../../ports/out/core-agent.reader.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { PluginSourceReader } from "../../ports/out/plugin-source.reader.ts";
import type { PluginWorkflowReader } from "../../ports/out/plugin-workflow.reader.ts";
import type { ValidatePluginQuery } from "./validate-plugin.query.ts";

export class ValidatePluginUseCase implements ValidatePluginPort {
  constructor(
    private readonly registry: Pick<PluginEntryRepository, "read">,
    private readonly source: Pick<
      PluginSourceReader,
      "exists" | "inspect" | "trustOf"
    >,
    private readonly coreAgents: CoreAgentReader,
    private readonly serverRoot: string,
    private readonly workflows?: PluginWorkflowReader,
  ) {}

  execute({ target }: ValidatePluginQuery): Validation {
    const entry = this.registry.read().find((e) => e.id === target);
    const path = entry?.path ?? resolve(target);
    requireTarget(target, entry !== undefined || this.source.exists(path));
    const trustedHash = entry?.trustedHash ?? "";
    const found = this.source.inspect(path, this.serverRoot, trustedHash);
    const validation = validationOf(
      path,
      found,
      this.coreAgents.ids(),
      this.source.exists(path) ? this.source.trustOf(path, trustedHash) : null,
    );
    return withWorkflows(validation, this.workflows?.of(path) ?? []);
  }
}
