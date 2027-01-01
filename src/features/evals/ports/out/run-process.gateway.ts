// This process, which runs are recorded under, and the others of its host.

export interface RunProcessGateway {
  readonly pid: number;
  readonly host: string;
  /** Whether a process with this pid exists on this host. */
  alive(pid: number): boolean;
  /** When that process started, in epoch ms; null when it cannot be known. */
  startedAt(pid: number): number | null;
}
