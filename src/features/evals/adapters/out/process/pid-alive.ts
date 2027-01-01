/** Whether a process with this pid exists: signal 0 throws ESRCH when it does not, EPERM when it is another user's. */
export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}
