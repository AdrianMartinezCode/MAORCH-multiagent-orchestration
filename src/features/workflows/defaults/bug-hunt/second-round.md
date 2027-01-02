Decide what the second and last round of crawling looks at. First write the path of every findings file of the first round into `run.md` of the hunt's folder (input `scope.folder`), and of every crawl that failed or was left out. A crawl that failed may have written findings before it did: look for its `findings.md` (the run's status names its task) and keep what is there.

Build the round from the "Not reached" lists and the situations nobody tried. Skip it (outcome `enough`) only when the first round found nothing major and no named situation is left untried, or when the limits leave no room. There is never a third round: what is still not reached goes in the report.

At most 3 tasks, code and pages together. Each item holds what its agent needs, since it sees nothing else:
- code, in `areas`: `{prefix, paths, situations, already_found}`, where `already_found` is the ids and one-line titles it must not report again;
- pages, in `pages`: `{prefix, pages, open, commands, already_found}`.

Give new prefixes, that no crawl of this hunt has had.

Outcome `again` with the lists, or `enough` with both empty.
