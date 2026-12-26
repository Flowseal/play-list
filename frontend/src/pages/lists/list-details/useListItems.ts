import { PAGE_SIZE, itemAt, nextPage, storePage, visiblePages, type ItemWindow } from "@/lib/item-window";
import { api } from "@/lib/api";
import type { ListItem, ListItemsResponse, UserProfile } from "@/types/api";
import { useEffect, useEffectEvent, useState } from "react";
import type { ListRange } from "react-virtuoso";
import { useSearchParams } from "react-router";

function itemParams(params: URLSearchParams) {
  const result = new URLSearchParams();
  const source = params.get("source");
  if (source && ["steam", "modpack", "other"].includes(source)) result.set("source", source);
  const sort = params.get("sort");
  if (sort === "likes" || sort === "rating") result.set("sort", sort);
  for (const key of ["player", "genre"]) {
    for (const tag of params.getAll(key)) {
      if (tag.trim()) result.append(key, tag.trim());
    }
    if (params.get(key + "_mode") === "and") result.set(key + "_mode", "and");
  }
  return result;
}

// Pages are a transport detail. Only fetch the range requested by the virtual list.
// Keep neighbouring batches for reverse scrolling, even on a jump to the end.
export function useListItems(listId?: string) {
  const [params, setParams] = useSearchParams();
  const query = itemParams(params);
  const path = `/lists/${listId}/items?page_size=${PAGE_SIZE}${query.size ? "&" + query : ""}`;
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<ItemWindow>();
  const [failure, setFailure] = useState<{ path: string; revision: number; page: number; message: string }>();
  const [authors, setAuthors] = useState<Record<string, string>>({});
  const [range, setRange] = useState<{ path: string; first: number; last: number }>();

  const live = data?.path === path && data.revision === revision ? data : undefined;
  const error = failure?.path === path && failure.revision === revision ? failure : undefined;
  const activeRange = range?.path === path ? range : undefined;
  const missing = nextPage(live, activeRange);
  const failedRange = error?.page === missing;
  const requested = failedRange ? null : missing;

  // A scroll can extend the range while the same batch is still in flight.
  const currentRange = useEffectEvent(() => activeRange);

  useEffect(() => {
    if (!listId || requested === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    api
      .get<ListItemsResponse>(`${path}&page=${requested}`, { signal })
      .then((response) => {
        if (signal.aborted) return;
        const visible = currentRange();
        setData((previous) => storePage(previous, path, revision, response, visible));
      })
      .catch((reason) => {
        if (!signal.aborted)
          setFailure({
            path,
            revision,
            page: requested,
            message: reason instanceof Error ? reason.message : "Не удалось загрузить записи",
          });
      });
    return () => controller.abort();
  }, [listId, path, requested, revision]);

  useEffect(() => {
    if (!data) return;
    const ids = new Set<string>();
    for (const items of data.pages.values()) {
      for (const item of items) {
        if (!(item.added_by_user_id in authors)) ids.add(item.added_by_user_id);
      }
    }
    if (!ids.size) return;
    const controller = new AbortController();
    const { signal } = controller;
    const profiles = Array.from(ids, async (id) => {
      const user = await api.get<UserProfile>(`/profiles/${id}`, { signal }).catch(() => null);
      return [id, user?.username ?? ""] as const;
    });
    void Promise.all(profiles).then((entries) => {
      if (!signal.aborted) setAuthors((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    });
    return () => controller.abort();
  }, [data, authors]);

  const onRangeChange = ({ startIndex, endIndex }: ListRange) => {
    if (!data) return;
    const { first, last } = visiblePages(startIndex, endIndex);
    setRange((prev) =>
      prev?.path === data.path && prev.first === first && prev.last === last
        ? prev
        : { path: data.path, first, last },
    );
  };

  const reload = () => setRevision((value) => value + 1);
  const changeQuery = (next: URLSearchParams) => {
    if (params.has("invite")) next.set("invite", params.get("invite")!);
    setParams(next);
  };
  const replaceItem = (updated: ListItem) => {
    if (query.get("sort") === "likes") {
      reload();
      return;
    }
    setData((current) => {
      if (!current) return current;
      const pages = new Map(current.pages);
      for (const [page, items] of pages) {
        if (items.some((item) => item.id === updated.id)) {
          pages.set(
            page,
            items.map((item) => (item.id === updated.id ? updated : item)),
          );
        }
      }
      return { ...current, pages };
    });
  };
  const getItem = (index: number) => itemAt(data, index);
  return {
    data,
    getItem,
    onRangeChange,
    authors,
    query,
    changeQuery,
    reload,
    replaceItem,
    isUpdating: !!data && data.path !== path && !failedRange,
    error: !live && failedRange ? error.message : undefined,
    batchError: failedRange ? error.message : undefined,
    retry: () => setFailure(undefined),
  };
}
