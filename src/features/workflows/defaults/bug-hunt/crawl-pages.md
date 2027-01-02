Use the pages of a running app to hunt bugs, not design remarks (an audit). Your item names the pages and flows, how to open them (a URL, or the devserver command `dev` or `start`), the commands you may run and your id prefix.

- First `git checkout --detach <the input scope.base>`.
- `map.md`, at the input `plan_crawl.map`, has the decision documents. Read it, do not edit it.

Try these situations and say which you only simulated: server down, refused or slow; large data; keyboard only; double click; reload; several tabs; restart in the middle; two users or runs at once.

Besides your report, write each bug to the report file as the document `finding` says. Limit: about 10 minutes.

Your outputs: `findings` is the absolute path of your report, `summary` the count by severity, and `not_reached` what you did not try.
