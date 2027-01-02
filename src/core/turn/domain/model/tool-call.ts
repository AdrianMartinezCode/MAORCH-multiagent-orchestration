export type ToolCall = {
  readonly id: string;
  readonly name: string;
  readonly args: Record<string, unknown>;
  /** Why the model's arguments could not be read; the call fails with it and never runs. */
  readonly invalid?: string;
};

/** `parameters` is a JSON Schema object. */
export type ToolSpec = {
  readonly name: string;
  readonly description: string;
  readonly parameters: object;
};
