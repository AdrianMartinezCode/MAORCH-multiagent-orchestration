Write `map.md` in the hunt's folder (input `scope.folder`) as the document `map-file` says, and plan the first round of crawling.

Use the map and the rig check from your inputs. Read the rig check by whether the test command ran to the end, not by its overall verdict:
- Tests run: the hunt goes on as asked.
- Tests cannot run: findings will be confirmed by reading, the hunt is find only, and the report says so. Write that in `map.md` and `run.md`.
- Some tests already fail: list them in `map.md`. Such a failure never counts against a fix.
- Nothing to install is not a failure, and neither is a repo with no tests.
- No UI: no page tasks. No decision documents: "should happen" rests on plain sense, with lower confidence.
- A UI starts with `npm run dev` or `npm start`, or the task gives its URL. Otherwise it is read as source and listed as "not opened".

If the map or the rig check is missing, do it yourself as far as your commands allow (a tiny repo you may map), and say so.

A hunt that is continued has findings files listed in `run.md`: plan only the areas that have none.

Give each item a prefix that no other crawl of this hunt has had, also a continued one: `A1`, `A2`, … for code, `P1`, `P2`, … for pages. Its findings are `A1-1`, `A1-2`.

Your outputs: `map` is the absolute path of `map.md`. `areas` is one item per area, at most 8, riskiest first: `{prefix, area, paths}`. `pages` is one item per page task, empty without a UI, at most 3: `{prefix, pages, open, commands}`, where `open` is the URL, or `dev` or `start` for the devserver command.
