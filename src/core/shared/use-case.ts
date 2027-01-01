/** The one contract of every command and query. `Output` is a Promise when the work waits. */
export interface UseCase<Input, Output> {
  execute(input: Input): Output;
}
