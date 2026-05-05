import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getListPath, getPublicProfilePath } from "@/routes";
import type { ListSummary } from "@/types/api";
import type { ReactNode } from "react";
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

  return (
    <Card className="flex h-[280px] w-[180px] gap-0 overflow-hidden py-0">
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
        </div>
      </Link>

      <div className="border-border mt-auto px-2 pt-1 pb-2">
        {owner ? (
          <Link
            to={getPublicProfilePath(owner.id)}
            className="text-muted-foreground hover:text-foreground block truncate text-xs underline-offset-4 hover:underline"
          >
            @{owner.username}
          </Link>
        ) : null}

        {footerActions ? <div className="mt-1 flex gap-1">{footerActions}</div> : null}
      </div>
    </Card>
  );
}
