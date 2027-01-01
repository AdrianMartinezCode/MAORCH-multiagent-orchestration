/** A bad or missing config file, naming the file and the field. Read by the loaders in `frontmatter.ts` and its callers. */
export class AgentConfigError extends Error {
  constructor(
    readonly file: string,
    readonly field: string | null,
    /** The message without the file and the field. */
    readonly problem: string,
  ) {
    super(`${file}: ${field ? `"${field}" ` : ""}${problem}`);
    this.name = "AgentConfigError";
  }
}
