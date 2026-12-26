import { type ReactNode } from "react";
import { Link } from "react-router";
import { Globe2, LockKeyhole } from "lucide-react";
import { itemCount, listGradient } from "@/lib/list-preview";
import { getListPath, getPublicProfilePath } from "@/routes";
import type { ListSummary } from "@/types/api";

function NewItemsCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span
      className="absolute top-2 right-2 min-w-6 rounded-full bg-notification px-1.5 text-center text-xs leading-6 font-semibold text-white"
      aria-label={`Новых записей: ${count}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function ListCard({
  list,
  owner,
  actions,
}: {
  list: ListSummary;
  owner?: { id: string; username: string };
  actions?: ReactNode;
}) {
  const Visibility = list.is_public ? Globe2 : LockKeyhole;
  const visibility = list.is_public ? "Публичный список" : "Приватный список";

  return (
    <article className="group relative min-w-0">
      <div className="relative aspect-[2/1] overflow-hidden rounded-xl">
        <div
          className="size-full motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
          style={{ backgroundImage: listGradient(list) }}
        />
        <NewItemsCount count={list.new_items_count} />
      </div>
      <div className="flex items-start justify-between gap-1 pt-3">
        <div className="min-w-0">
          <h3 className="line-clamp-2 text-[0.975rem] leading-5 font-semibold wrap-anywhere underline-offset-4 group-hover:underline">
            <Link
              to={getListPath(list.id)}
              className="after:absolute after:inset-0 after:rounded-xl"
              title={list.name}
            >
              {list.name}
            </Link>
          </h3>
          <div className="text-muted-foreground mt-1.5 flex items-center gap-1.5 text-sm">
            <span title={visibility}>
              <Visibility className="size-3.5" aria-label={visibility} />
            </span>
            {itemCount(list.items_count)}
          </div>
        </div>
        {actions && <div className="relative -mt-2 -mr-1">{actions}</div>}
      </div>
      {owner && (
        <Link
          to={getPublicProfilePath(owner.id)}
          className="relative text-muted-foreground hover:text-foreground mt-1 block w-fit max-w-full truncate text-sm underline-offset-4 hover:underline"
        >
          @{owner.username}
        </Link>
      )}
    </article>
  );
}
