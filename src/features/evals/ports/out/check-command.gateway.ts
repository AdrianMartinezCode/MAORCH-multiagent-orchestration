// Runs a case's `run:` command. It only runs: the gate is asked by whoever calls.

export type CommandRun = {
  /** Null when the command gave no exit code, such as on a timeout. */
  exitCode: number | null;
  /** The tail of what it printed. */
  output: string;
};

export interface CheckCommandGateway {
  run(command: string, cwd: string): Promise<CommandRun>;
}
