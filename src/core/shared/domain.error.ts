export type ErrorKind = "invalid" | "denied" | "not_found" | "conflict";

export abstract class DomainError extends Error {
  abstract readonly kind: ErrorKind;
}
