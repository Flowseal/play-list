import { api } from "@/lib/api";
import { useEffect, useState } from "react";
import type { SearchOption } from "./query";

export function useOptions(kind: "mod" | "facets" | "tag", query = "") {
  const [loaded, setLoaded] = useState<{ path: string; items?: SearchOption[] }>();
  const [retry, setRetry] = useState(0);
  const path = `/search/options?kind=${kind}&q=${encodeURIComponent(query.trim())}`;
  const wait = kind === "mod" && query.trim().length < 2;
  useEffect(() => {
    if (wait) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        api
          .get<SearchOption[]>(path, { signal: controller.signal })
          .then((items) => setLoaded({ path, items }))
          .catch(() => {
            if (!controller.signal.aborted) setLoaded({ path });
          });
      },
      kind === "mod" ? 300 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [path, kind, retry, wait]);
  return {
    items: loaded?.path === path ? loaded.items : undefined,
    error: loaded?.path === path && !loaded.items,
    wait,
    retry: () => {
      setLoaded(undefined);
      setRetry((n) => n + 1);
    },
  };
}

export type Options = ReturnType<typeof useOptions>;
