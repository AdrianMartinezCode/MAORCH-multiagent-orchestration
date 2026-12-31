// The server's app as the tests build it. `main/` wires the real one; a
// dependency the app gains is filled in here, not in every test (ADR 0206).
export { createApp } from "../../src/adapters/in/http/app.ts";
