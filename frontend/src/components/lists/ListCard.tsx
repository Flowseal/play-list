import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { getItemUpdatedTimestamp, getListLastViewedAtKey, toTimestamp } from "@/lib/list-timestamps";
import { getListPath, getPublicProfilePath } from "@/routes";
import type { ListItemsResponse, ListSummary } from "@/types/api";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";

type ListCardOwner = {
  id: string;
  username: string;
};

const resolvePreviewType = (url: string | null): "steam" | "modpack" | "other" => {
  if (!url) {
    return "other";
  }

  if (url.startsWith("https://store.steampowered.com/app/")) {
    return "steam";
  }

  if (url.startsWith("https://www.curseforge.com/minecraft/modpacks/")) {
    return "modpack";
  }

  return "other";
};

export function ListCard({
  list,
  owner,
  footerActions,
}: {
  list: ListSummary;
  owner?: ListCardOwner;
  footerActions?: ReactNode;
}) {
  const previewType = resolvePreviewType(list.preview_item_url);
  const paletteClass =
    previewType === "steam"
      ? "from-slate-900 via-slate-700 to-slate-500"
      : previewType === "modpack"
        ? "from-emerald-900 via-emerald-700 to-emerald-500"
        : "from-stone-900 via-stone-700 to-stone-500";
  const [newItemsCount, setNewItemsCount] = useState<number | null>(null);

  useEffect(() => {
    const rawLastViewedAt = localStorage.getItem(getListLastViewedAtKey(list.id));
    if (!rawLastViewedAt) {
      setNewItemsCount(null);
      return;
    }

    const lastViewedAtTimestamp = toTimestamp(rawLastViewedAt);
    if (lastViewedAtTimestamp <= 0) {
      setNewItemsCount(null);
      return;
    }

    const listUpdatedAtTimestamp = toTimestamp(list.updated_at);
    if (listUpdatedAtTimestamp <= lastViewedAtTimestamp) {
      setNewItemsCount(0);
      return;
    }

    let cancelled = false;

    const loadNewItemsCount = async () => {
      try {
        const response = await api.get<ListItemsResponse>(`/lists/${list.id}/items`);
        if (cancelled) {
          return;
        }

        const count = response.items.filter(
          (item) => getItemUpdatedTimestamp(item) > lastViewedAtTimestamp,
        ).length;
        setNewItemsCount(count);
      } catch {
        if (!cancelled) {
          setNewItemsCount(0);
        }
      }
    };

    void loadNewItemsCount();

    return () => {
      cancelled = true;
    };
  }, [list.id, list.updated_at]);

  return (
    <Card className="relative flex h-[280px] w-[180px] gap-0 overflow-hidden py-0">
      {newItemsCount !== null && newItemsCount > 0 ? (
        <div className="pointer-events-none absolute top-3 right-2 z-20 flex min-w-6 aspect-square items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-semibold leading-none text-white">
          {newItemsCount > 99 ? "99+" : newItemsCount}
        </div>
      ) : null}
      <Link to={getListPath(list.id)} className="group block overflow-hidden rounded-t-4xl">
        <div className="relative h-[128px] overflow-hidden rounded-t-4xl rounded-b-none">
          {list.preview_item_url ? (
            <div className={["absolute inset-0 bg-gradient-to-br", paletteClass].join(" ")}>
              <div className="absolute bottom-2 right-2">
                <Badge variant="secondary">
                  {previewType === "steam"
                    ? "Steam"
                    : previewType === "modpack"
                      ? "Modpack"
                      : "Источник"}
                </Badge>
              </div>
            </div>
          ) : (
            <Skeleton className="h-full w-full rounded-none" />
          )}
        </div>
        <div className="space-y-2 px-3 py-2">
          <p className="line-clamp-2 text-sm font-semibold leading-5 group-hover:underline">
            {list.name}
          </p>
          <p className="text-muted-foreground text-xs">Элементов: {list.items_count}</p>
          <p className="text-muted-foreground text-xs">{list.is_public ? "Публичный" : "Приватный"}</p>
          {owner ? (
            <Link
              to={getPublicProfilePath(owner.id)}
              className="text-muted-foreground hover:text-foreground truncate text-xs underline-offset-4 hover:underline"
            >
            @{owner.username}
          </Link>
        ) : null}
        </div>
      </Link>

      <div className="border-border mt-auto px-2 pt-1 pb-2">
        {footerActions ? <div className=" flex gap-1">{footerActions}</div> : null}
      </div>
    </Card>
  );
}
