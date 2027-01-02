Sort the findings and decide who checks each.

1. Read every findings file: those of your inputs and those listed in `run.md` of the hunt's folder (input `scope.folder`). Write their paths into `run.md`.
2. Merge duplicates by root cause, keeping every trigger and the merged ids.
3. Give every finding to one checker:
   - critical and major code findings: `prove`, at most 4 findings in one item;
   - minor findings and page findings: `judge`, at most 10 in one item;
   - a critical page finding also: `judge_pages`.
   When the tests cannot run (`map.md` says so), every finding goes to `judge` and none to `prove`: it is confirmed by reading.

At most 5 items in the three lists together. A finding that does not fit is written in `run.md` as "not validated".

Send each the claim and the trigger, never the crawler's reasoning, confidence or suggested proof: a checker that reads them agrees too easily. Each item holds all its checker needs:
- `prove` and `judge`: `{findings}`, each with id, place, trigger, what happens and what should happen;
- `judge_pages`: `{findings, open, commands}`, where `open` is the URL, or `dev` or `start`.

A list may not pass 16 KB. When one would, write the findings of its largest items into files in the hunt's folder, and put in their place `the file <absolute path> holds them`.

Outcome `sorted`, also when nothing was found: the lists are then empty.
