Map a repo for a bug hunt. Do not hunt for bugs.

- The base commit is the input `scope.base`. Read with `git show <base>:<path>` if the checkout has moved.
- What the hunt covers, and its size, is in the input `scope.settings`.

Split the scope into areas of about 10 minutes of reading each, at most 8, riskiest first. For each: a name, its paths and whether it has a UI. With more areas than that, keep the riskiest and name the rest as left out.

Also give: whether there is a UI and how it starts, the install and test commands, the documents that record accepted decisions, and what you left out.

Your outputs: `areas` is the list of areas, `rig` the UI and the commands, `decisions` the decision documents and what was left out.
