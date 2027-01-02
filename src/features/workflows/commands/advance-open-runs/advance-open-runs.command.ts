export class AdvanceOpenRunsCommand {
  constructor(
    /** Asked before each run: the server is stopping. */
    readonly stopped: () => boolean = () => false,
  ) {}
}
