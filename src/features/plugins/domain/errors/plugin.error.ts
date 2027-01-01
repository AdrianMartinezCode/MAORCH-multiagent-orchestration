import {
  DomainError,
  type ErrorKind,
} from "../../../../core/shared/domain.error.ts";

export type PluginErrorCode =
  | "not_git_repo"
  | "outside_home"
  | "no_manifest"
  | "bad_manifest"
  | "duplicate_id"
  | "bad_workspace"
  | "unknown_plugin"
  | "broken"
  | "open_tasks";

const KINDS: Record<PluginErrorCode, ErrorKind> = {
  not_git_repo: "invalid",
  outside_home: "invalid",
  no_manifest: "invalid",
  bad_manifest: "invalid",
  duplicate_id: "conflict",
  bad_workspace: "invalid",
  unknown_plugin: "not_found",
  broken: "conflict",
  open_tasks: "conflict",
};

/** A use case that refuses; `code` says why, the message says it for a person. */
export class PluginError extends DomainError {
  override readonly name = "PluginError";
  readonly kind: ErrorKind;

  constructor(
    readonly code: PluginErrorCode,
    message: string,
    /** The open tasks that stop `unregister`. */
    readonly tasks: string[] = [],
  ) {
    super(message);
    this.kind = KINDS[code];
  }
}
