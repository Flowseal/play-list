import type { ListItem, ListItemsResponse } from "@/types/api";

export const PAGE_SIZE = 12;
const pageFor = (index: number) => Math.floor(index / PAGE_SIZE) + 1;

export type ItemWindow = {
  path: string;
  revision: number;
  total: number;
  pages: Map<number, ListItem[]>;
};

export function itemAt(data: ItemWindow | undefined, index: number) {
  return data?.pages.get(pageFor(index))?.[index % PAGE_SIZE];
}

export function visiblePages(startIndex: number, endIndex: number) {
  // A divider can land exactly on a batch boundary. Include the preceding item.
  return { first: pageFor(Math.max(0, startIndex - 1)), last: pageFor(endIndex) };
}

export function nextPage(
  data: ItemWindow | undefined,
  range: ReturnType<typeof visiblePages> = { first: 1, last: 1 },
) {
  // Deleting the final item can remove an entire batch.
  const limit = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : range.last;
  for (let page = Math.min(range.first, limit); page <= Math.min(range.last, limit); page++) {
    if (!data?.pages.has(page)) return page;
  }
  return null;
}

export function storePage(
  previous: ItemWindow | undefined,
  path: string,
  revision: number,
  response: ListItemsResponse,
  range: ReturnType<typeof visiblePages> = { first: response.page, last: response.page },
): ItemWindow {
  const { page, items, total } = response;
  const keep = previous?.path === path && previous.revision === revision && previous.total === total;
  const pages = new Map(keep ? previous.pages : []);
  pages.set(page, items);
  // Retain two nearby batches in either direction, including when jumping backwards.
  const first = Math.min(range.first, page);
  const last = Math.max(range.last, page);
  for (const key of pages.keys()) {
    if (key < first - 2 || key > last + 2) pages.delete(key);
  }
  return { path, revision, total, pages };
}
