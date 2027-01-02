Check a branch with merged bug fixes as a whole. First `git checkout --detach <the input scope.branch>`. You run alone: no other work of this hunt is open.

Criteria: the dependencies install and every check passes. Nothing to install is not a failure, and neither is a dependency step you cannot run when the tests still run. `map.md`, in the folder of the input `scope.folder`, has the commands (split the slow ones by folder) and the tests that already failed at the base commit: those do not count.

A test that fails and is not in that list: run the full command once more. One that fails both times may be a real race: report it, do not run it again. Change no code.

Your output `report` is the verdict of each command and what fails. Outcome `pass` or `fail`.
