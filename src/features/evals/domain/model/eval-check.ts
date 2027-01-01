// The gate's view of a case's `run:` command (ADR 0162 §4): `eval_check(Target, Cmd)`.

export type EvalCheck = {
  kind: "eval_check";
  /** The agent or `team:<id>` under test. */
  target: string;
  /** The command, with its whitespace squashed. */
  command: string;
};

/** The caller the gate sees for a case's commands; the rule reads its `evals:` prefix. */
export const CHECK_CALLER = "evals:check";

/** The action for `command`, whitespace squashed the way the Bash rules read it. */
export const evalCheck = (target: string, command: string): EvalCheck => ({
  kind: "eval_check",
  target,
  command: command.trim().replace(/\s+/g, " "),
});
