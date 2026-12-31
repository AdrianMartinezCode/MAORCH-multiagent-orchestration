/**
 * The rules do not load: the server's own files are wrong, so this is no
 * refusal (`DomainError`). Thrown by every load until they are fixed, and
 * printed once.
 */
export class RulesLoadError extends Error {}
