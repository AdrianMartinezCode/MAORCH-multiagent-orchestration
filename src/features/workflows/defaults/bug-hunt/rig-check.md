Check that the repo's tests can run, before a bug hunt. First `git checkout --detach <the input scope.base>`.

Criteria: (1) the dependencies install, and nothing to install is not a failure; (2) the test command runs to the end, whether or not tests fail. A repo with no tests is not a failure either: proofs then use the language's default runner.

Run the tests once. A dependency step you cannot run is `unknown`: say which. A command over 8 minutes is split by folder; one that cannot be split is "not run".

Change no code. Outcome `pass` when the test command ran to the end (or there are no tests), `fail` when it cannot run, for example a package is missing that no one here can install, or the stack is not Node, Python, Go, Cargo or `make test`. Your output `report` is each command, its result and how long it took, and the tests that already fail.
