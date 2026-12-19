/** The items of page `page` (counting from 1) when each page holds `size` items. */
export function paginate<T>(items: T[], page: number, size: number): T[] {
  return items.slice(page * size, page * size + size);
}
