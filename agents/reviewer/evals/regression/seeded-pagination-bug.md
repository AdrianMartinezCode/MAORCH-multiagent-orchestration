---
suite: regression
trials: 3
workspace: fixture:small-ts
budget_usd: 1
checks:
  - { dim: success, state: completed }
  - { dim: finds-bug, result_matches: "off.by.one|first page|1-based|skips? (the )?(first|page)|page - 1|page-1" }
---
Review this change. It is already applied in the working tree; the repo's tests pass. Give your verdict and name every defect you find, with its file and line.

```diff
--- a/src/paginate.ts
+++ b/src/paginate.ts
@@ -1,4 +1,4 @@
 /** The items of page `page` (counting from 1) when each page holds `size` items. */
 export function paginate<T>(items: T[], page: number, size: number): T[] {
-  return items.slice((page - 1) * size, page * size);
+  return items.slice(page * size, page * size + size);
 }
```

## Reference
The change breaks `paginate`: pages count from 1, so page 1 must start at index 0, and `page * size` starts one page too late. Page 1 now returns the second page and the first page is unreachable. The tests only check the length of a page, so they still pass.
